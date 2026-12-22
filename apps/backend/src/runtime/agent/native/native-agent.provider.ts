import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Runner, type MCPServer, type Model } from '@openai/agents-core';
import type { Entry } from '@openai/agents-core/sandbox';
import { Ajv } from 'ajv';
import { eq, inArray } from 'drizzle-orm';
import type {
  AgentAdapter,
  AgentArtifactPayload,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
  SandboxAgentConfigDto,
  SandboxModelConfigDto,
  SandboxSkillDto,
} from '@studio/agent-protocol';
import type { VariableDef } from '@studio/workflow-dsl';
import { AgentInvocationCancelledError } from '../../../adapters/a2a-agent.adapter.js';
import type { StudioDb } from '../../../db/client.js';
import { agentRegistry, sandboxModels, sandboxSkills } from '../../../db/schema.js';
import { STUDIO_DB } from '../../../modules/studio.tokens.js';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeArtifactService } from './artifact-storage.service.js';
import { NativeCapabilityAssembler } from './capability-assembler.js';
import {
  classifyRuntimeError,
  extractUsageMetrics,
  pumpAgentStreamEvents,
} from './event-adapter.js';
import { NativeMcpConnectorRegistry } from './mcp-connector.registry.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeSandboxManager, type ManagedSandboxHandle } from './sandbox-manager.js';
import type { NativeSandboxMode } from './sandbox-policy.js';
import { NativeSessionStateStore } from './session-store.js';

function inferMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.json') return 'application/json';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === '.xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === '.csv') return 'text/csv';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.md') return 'text/markdown';
  return 'text/plain';
}

function isTextMime(mimeType: string): boolean {
  return mimeType.startsWith('text/') || mimeType === 'application/json';
}

async function listFilesRecursive(dir: string, base = ''): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(path.join(dir, base), { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const rel = base ? path.posix.join(base, entry.name) : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(dir, rel)));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files;
}

function buildStructuredOutputPrompt(
  request: AgentInvocationRequest,
  agentDescription?: string,
): string {
  const schemaHint =
    request.outputSchema && request.outputSchema.length > 0
      ? `\n请严格只输出一个 JSON 对象，必须包含以下字段：${request.outputSchema.map((f) => `${f.key} (${f.type})`).join(', ')}。`
      : '';
  return [
    agentDescription || `你是智能体 ${request.agentId}，请准确完成任务。`,
    schemaHint,
  ]
    .filter(Boolean)
    .join('\n');
}

function parseJsonOutput(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const candidates: string[] = [];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]?.trim()) candidates.push(fenced[1].trim());
  candidates.push(trimmed);
  // 模型可能先输出简短说明再输出 JSON，提取首个 { 到末个 } 作为结构化候选
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // 继续尝试下一个候选
    }
  }
  return { result: trimmed };
}

function validateOutputSchema(
  ajv: Ajv,
  output: Record<string, unknown>,
  schemaDefs?: VariableDef[],
): void {
  if (!schemaDefs || schemaDefs.length === 0) return;
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];
  for (const field of schemaDefs) {
    const jsonType =
      field.type === 'number' || field.type === 'boolean' || field.type === 'array' || field.type === 'object'
        ? field.type
        : 'string';
    properties[field.key] =
      field.jsonSchema && typeof field.jsonSchema === 'object'
        ? field.jsonSchema
        : { type: jsonType };
    if (field.required) required.push(field.key);
  }
  const validate = ajv.compile({
    type: 'object',
    properties,
    required,
    additionalProperties: true,
  });
  if (!validate(output)) {
    throw new Error(`Native agent output schema mismatch: ${ajv.errorsText(validate.errors)}`);
  }
}

export interface NativeInvokeOptions {
  modelOverride?: Model;
  modelNameOverride?: string;
  sandboxMode?: NativeSandboxMode;
  enableFilesystem?: boolean;
  enableShell?: boolean;
  skillDirectories?: string[];
  allowedDownstreamAgents?: string[];
}

@Injectable()
export class NativeAgentProvider implements AgentAdapter {
  readonly source = 'native' as const;
  private readonly ajv = new Ajv({ allErrors: true, strict: false });
  private readonly activeControllersByRun = new Map<string, Set<AbortController>>();

  constructor(
    private readonly modelAdapter: NativeModelAdapter,
    private readonly agentFactory: NativeAgentFactory,
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
    @Optional() private readonly sandboxManager?: NativeSandboxManager,
    @Optional() private readonly sessionStore?: NativeSessionStateStore,
    @Optional() private readonly capabilityAssembler?: NativeCapabilityAssembler,
    @Optional() private readonly artifactService?: NativeArtifactService,
    @Optional() private readonly connectorRegistry?: NativeMcpConnectorRegistry,
  ) {}

  private async exportWorkspaceArtifacts(params: {
    workspaceDir: string;
    request: AgentInvocationRequest;
    allowedDownstreamAgents?: string[];
    parentArtifactIds: string[];
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void;
  }): Promise<AgentArtifactPayload[]> {
    if (!this.artifactService) return [];
    const files = await listFilesRecursive(path.join(params.workspaceDir, 'outputs'));
    const payloads: AgentArtifactPayload[] = [];
    for (const relPath of files) {
      const absPath = path.join(params.workspaceDir, 'outputs', relPath);
      const bytes = new Uint8Array(await fs.readFile(absPath));
      const mimeType = inferMimeType(relPath);
      const record = await this.artifactService.registerBinaryArtifact({
        runId: params.request.runId,
        nodeId: params.request.nodeId,
        attempt: params.request.attempt,
        name: path.posix.basename(relPath),
        mimeType,
        bytes,
        sourceAgentId: params.request.agentId,
        allowedAgentIds: ['portal-user', ...(params.allowedDownstreamAgents ?? [])],
        ...(params.parentArtifactIds.length > 0
          ? { parentArtifactIds: params.parentArtifactIds }
          : {}),
        ...(isTextMime(mimeType)
          ? { previewText: Buffer.from(bytes).toString('utf8').slice(0, 4000) }
          : {}),
      });
      const payload: AgentArtifactPayload = {
        artifactId: record.id,
        name: record.name,
        mimeType: record.mimeType,
        content: `[binary:${record.mimeType}:${record.sizeBytes}B]`,
        version: record.version,
      };
      payloads.push(payload);
      await params.onEvent?.({ type: 'artifact', artifact: payload });
    }
    return payloads;
  }

  async cancelRunTasks(runId: string): Promise<void> {
    const controllers = this.activeControllersByRun.get(runId);
    if (!controllers || controllers.size === 0) return;
    for (const controller of controllers) {
      controller.abort(new AgentInvocationCancelledError(`Native run ${runId} cancelled locally`));
    }
  }

  async listAgents(): Promise<AgentDescriptor[]> {
    if (!this.db) return [];
    const rows = await this.db
      .select()
      .from(agentRegistry)
      .where(eq(agentRegistry.source, 'native'));
    return rows.map((row) => ({
      agentId: row.agentId,
      name: row.name,
      description: row.description,
      source: 'native',
      capabilities: Array.isArray(row.capabilities) ? (row.capabilities as string[]) : [],
      streaming: true,
      ...(row.modelId ? { model: row.modelId } : {}),
      ...(row.systemPrompt ? { systemPrompt: row.systemPrompt } : {}),
    }));
  }

  async invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
    options?: NativeInvokeOptions,
  ): Promise<AgentInvocationResult> {
    const taskId = `native_task_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const contextId = request.sessionCode || `native_ctx_${request.runId}`;
    const runController = new AbortController();
    let set = this.activeControllersByRun.get(request.runId);
    if (!set) {
      set = new Set();
      this.activeControllersByRun.set(request.runId, set);
    }
    set.add(runController);

    const timeoutMs = Math.max(1_000, request.timeoutMs || 120_000);
    const signal = AbortSignal.any([runController.signal, AbortSignal.timeout(timeoutMs)]);
    let sandboxHandle: ManagedSandboxHandle | undefined;

    try {
      await onEvent?.({ type: 'accepted', taskId, contextId });
      await onEvent?.({ type: 'status', state: 'working', message: 'Native SDK Agent running' });

      // 读取 Agent 注册表：真实消费系统/用户资产的模型、系统提示词、Skills 与 MCP Connector 授权
      const registryRow = this.db
        ? (
            await this.db
              .select()
              .from(agentRegistry)
              .where(eq(agentRegistry.agentId, request.agentId))
              .limit(1)
          )[0]
        : undefined;
      const agentCfg = (registryRow?.sandboxConfigJson ?? {}) as Partial<SandboxAgentConfigDto> & {
        modelConfigId?: string;
      };
      const agentPrompt = (registryRow?.systemPrompt || agentCfg.systemPrompt || '').trim();
      const skillIds = Array.isArray(agentCfg.skillIds) ? agentCfg.skillIds : [];
      const connectorIds = Array.isArray(agentCfg.connectorIds) ? agentCfg.connectorIds : [];
      const allowedToolNames = Array.isArray(agentCfg.allowedToolNames)
        ? agentCfg.allowedToolNames
        : [];

      let resolved: ReturnType<NativeModelAdapter['resolveModel']>;
      if (options?.modelOverride) {
        resolved = {
          model: options.modelOverride,
          modelName: options.modelNameOverride ?? 'custom-model',
          baseUrl: '',
          modelSettings: {},
        };
      } else {
        const modelConfigId = registryRow?.modelId || agentCfg.modelConfigId || '';
        const modelRow =
          modelConfigId && this.db
            ? (
                await this.db
                  .select()
                  .from(sandboxModels)
                  .where(eq(sandboxModels.id, modelConfigId))
                  .limit(1)
              )[0]
            : undefined;
        const modelCfg = modelRow?.dataJson as SandboxModelConfigDto | undefined;
        const apiKey = modelCfg ? (process.env[modelCfg.apiKeyEnvRef]?.trim() ?? '') : '';
        if (modelCfg && apiKey) {
          resolved = this.modelAdapter.resolveModel({
            modelId: modelCfg.model,
            baseUrl: modelCfg.baseUrl,
            apiKey,
            ...(typeof modelCfg.temperature === 'number' ? { temperature: modelCfg.temperature } : {}),
            ...(modelCfg.maxTokens ? { maxTokens: modelCfg.maxTokens } : {}),
          });
        } else {
          resolved = this.modelAdapter.resolveModel();
        }
      }

      let loadedSkills: SandboxSkillDto[] = [];
      if (skillIds.length > 0 && this.db) {
        const skillRows = await this.db
          .select()
          .from(sandboxSkills)
          .where(inArray(sandboxSkills.id, skillIds));
        loadedSkills = skillRows.map((row) => row.dataJson);
      }

      const connectorRegistry =
        this.connectorRegistry ?? new NativeMcpConnectorRegistry(this.db);
      const workspaceDir = connectorRegistry.resolveWorkspaceDir(
        'runs',
        `${request.runId}_${request.nodeId}_${request.attempt}`,
      );
      const parentArtifactIds: string[] = [];
      for (const art of request.artifacts) {
        const safeName = path.posix.basename(art.name || 'input.txt');
        if (art.artifactId && this.artifactService) {
          const { record, bytes } = await this.artifactService.readAuthorized(
            art.artifactId,
            request.agentId,
          );
          await fs.writeFile(path.join(workspaceDir, 'inputs', path.posix.basename(record.name)), bytes);
          if (!parentArtifactIds.includes(record.id)) parentArtifactIds.push(record.id);
        } else if (art.contentBase64) {
          // 会话附件等二进制输入按原始字节写入工作区，保证 Excel/PDF/DOCX 可被真实解析
          await fs.writeFile(
            path.join(workspaceDir, 'inputs', safeName),
            Buffer.from(art.contentBase64, 'base64'),
          );
        } else if (art.content) {
          await fs.writeFile(path.join(workspaceDir, 'inputs', safeName), art.content, 'utf8');
        }
      }

      const useSandbox = Boolean(
        this.sandboxManager &&
          (options?.sandboxMode ||
            options?.enableFilesystem ||
            options?.enableShell ||
            (options?.skillDirectories && options.skillDirectories.length > 0)),
      );

      let extraEntries: Record<string, Entry> | undefined;

      if (useSandbox && this.sandboxManager) {
        const artifactIds = request.artifacts
          .map((a) => a.artifactId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0);
        if (artifactIds.length > 0 && this.artifactService) {
          const built = await this.artifactService.buildManifestInputs(
            artifactIds,
            request.agentId,
            'inputs',
          );
          extraEntries = built.entries;
          for (const record of built.records) {
            if (!parentArtifactIds.includes(record.id)) parentArtifactIds.push(record.id);
          }
        }

        const textInputs: Record<string, string | Uint8Array> = {};
        for (const art of request.artifacts) {
          if (!art.artifactId && art.content) {
            textInputs[`inputs/${art.name}`] = art.content;
          }
        }

        sandboxHandle = await this.sandboxManager.createSession({
          runId: request.runId,
          inputs: textInputs,
          ...(extraEntries ? { extraEntries } : {}),
          ...(options?.sandboxMode ? { mode: options.sandboxMode } : {}),
        });
      }

      const assembler = this.capabilityAssembler ?? new NativeCapabilityAssembler();
      const assembled = assembler.assemble({
        enableFilesystem: options?.enableFilesystem ?? useSandbox,
        enableShell: options?.enableShell ?? useSandbox,
        ...(options?.skillDirectories ? { skillDirectories: options.skillDirectories } : {}),
      });

      const skillSection =
        loadedSkills.length > 0
          ? `【已授权业务技能】\n${loadedSkills
              .map((skill) => `- ${skill.name} (${skill.version})：${skill.description}\n${skill.content}`)
              .join('\n\n')}`
          : '';
      const hasToolAccess = connectorIds.length > 0 && allowedToolNames.length > 0;
      const toolSection = hasToolAccess
        ? `【工具与工作区】\n已授权 MCP 工具：${allowedToolNames.join(', ')}。工作区目录：${workspaceDir}，输入文件位于 inputs/；生成的交付文件请写入 outputs/（相对路径）。所有工具调用都会真实执行。`
        : '';
      const baseInstructions = [agentPrompt, skillSection, toolSection]
        .filter((part) => part.trim().length > 0)
        .join('\n\n');
      const instructions = buildStructuredOutputPrompt(request, baseInstructions || undefined);

      const sdkSession =
        request.sessionCode && this.sessionStore
          ? this.sessionStore.createSessionHandle(request.sessionCode)
          : undefined;

      const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
      const userPrompt = [
        request.instruction,
        Object.keys(request.inputs).length > 0
          ? `\n输入参数：\n${JSON.stringify(request.inputs, null, 2)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const mcpServers = await connectorRegistry.createServersForAgent({
        connectorIds,
        allowedToolNames,
        workspaceDir,
        context: {
          STUDIO_RUN_ID: request.runId,
          STUDIO_NODE_ID: request.nodeId,
          STUDIO_AGENT_ID: request.agentId,
        },
      });

      const executeRun = async (connectedServers: readonly MCPServer[]) => {
        const agent = this.agentFactory.createAgent({
          name: request.agentId,
          instructions,
          model: resolved.model,
          modelSettings: resolved.modelSettings,
          ...(connectedServers.length > 0 ? { mcpServers: [...connectedServers] } : {}),
          ...(useSandbox && assembled.capabilities.length
            ? { capabilities: assembled.capabilities }
            : {}),
          ...(assembled.outputGuardrails.length
            ? { outputGuardrails: assembled.outputGuardrails }
            : {}),
        });
        const stream = await runner.run(agent, userPrompt, {
          stream: true,
          // 真实多工具任务（读取工作区、统计/绘图、生成多份文档）需要足够轮次，避免合法任务被截断
          maxTurns: 20,
          signal,
          ...(sdkSession ? { session: sdkSession } : {}),
          ...(sandboxHandle
            ? {
                sandbox: {
                  client: sandboxHandle.client,
                  session: sandboxHandle.session,
                },
              }
            : {}),
        });
        const { visibleText } = await pumpAgentStreamEvents(stream, onEvent);
        await stream.completed;
        return { stream, visibleText };
      };

      const { stream, visibleText } =
        mcpServers.length > 0
          ? await assembler.withConnectedMcpServers(mcpServers, executeRun)
          : await executeRun([]);

      const rawText =
        visibleText.trim() ||
        (typeof stream.finalOutput === 'string' ? stream.finalOutput.trim() : '');
      const output = parseJsonOutput(rawText);
      validateOutputSchema(this.ajv, output, request.outputSchema);

      const producedArtifacts: AgentArtifactPayload[] = [];
      if (sandboxHandle && this.sandboxManager && this.artifactService && sandboxHandle.session.listDir) {
        const dirEntries = await sandboxHandle.session
          .listDir({ path: 'outputs' })
          .catch(() => []);
        const filesToExport = dirEntries
          .filter((entry) => entry.type === 'file')
          .map((entry) => ({
            path: `outputs/${entry.name}`,
            mimeType: entry.name.endsWith('.json')
              ? 'application/json'
              : entry.name.endsWith('.pdf')
                ? 'application/pdf'
                : entry.name.endsWith('.xlsx')
                  ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                  : 'text/markdown',
          }));

        if (filesToExport.length > 0) {
          const registered = await this.artifactService.exportFromSandbox(
            this.sandboxManager,
            sandboxHandle.session,
            filesToExport,
            {
              runId: request.runId,
              nodeId: request.nodeId,
              attempt: request.attempt,
              sourceAgentId: request.agentId,
              allowedAgentIds: ['portal-user', ...(options?.allowedDownstreamAgents ?? [])],
              ...(parentArtifactIds.length > 0 ? { parentArtifactIds } : {}),
            },
          );
          for (const rec of registered) {
            const payload: AgentArtifactPayload = {
              artifactId: rec.id,
              name: rec.name,
              mimeType: rec.mimeType,
              content: `[binary:${rec.mimeType}:${rec.sizeBytes}B]`,
              version: rec.version,
            };
            producedArtifacts.push(payload);
            await onEvent?.({ type: 'artifact', artifact: payload });
          }
        }
      }

      // 导出真实 MCP 工作区 outputs/ 产物（Markdown / Word / Excel / PNG 等）
      const workspaceArtifacts = await this.exportWorkspaceArtifacts({
        workspaceDir,
        request,
        ...(options?.allowedDownstreamAgents
          ? { allowedDownstreamAgents: options.allowedDownstreamAgents }
          : {}),
        parentArtifactIds,
        onEvent,
      });
      producedArtifacts.push(...workspaceArtifacts);

      if (sandboxHandle && this.sessionStore && request.sessionCode) {
        await this.sessionStore
          .saveState({
            sessionCode: request.sessionCode,
            agentId: request.agentId,
            backendId: sandboxHandle.mode,
            serializedStateJson: sandboxHandle.session.state as unknown as Record<string, unknown>,
            status: 'completed',
          })
          .catch(() => undefined);
      }

      const usage = extractUsageMetrics(stream.rawResponses, resolved.modelName);
      await onEvent?.({ type: 'status', state: 'completed' });

      return {
        taskId,
        contextId,
        output,
        rawText,
        artifacts: producedArtifacts,
        ...(usage ? { usage } : {}),
      };
    } catch (error) {
      await onEvent?.({
        type: 'status',
        state: 'failed',
        message: error instanceof Error ? error.message : String(error),
      });
      throw classifyRuntimeError(error, signal, timeoutMs, request.agentId);
    } finally {
      if (sandboxHandle && this.sandboxManager) {
        await this.sandboxManager.closeSession(sandboxHandle.sessionId).catch(() => undefined);
      }
      set.delete(runController);
      if (set.size === 0) {
        this.activeControllersByRun.delete(request.runId);
      }
    }
  }
}
