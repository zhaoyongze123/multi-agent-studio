import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Model } from '@openai/agents-core';
import type { Entry } from '@openai/agents-core/sandbox';
import { Ajv } from 'ajv';
import { eq } from 'drizzle-orm';
import type {
  AgentAdapter,
  AgentArtifactPayload,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
} from '@studio/agent-protocol';
import type { VariableDef } from '@studio/workflow-dsl';
import { AgentInvocationCancelledError } from '../../../adapters/a2a-agent.adapter.js';
import type { StudioDb } from '../../../db/client.js';
import { agentRegistry } from '../../../db/schema.js';
import { ModelsService } from '../../../modules/models.service.js';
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
import {
  inferWorkspaceMimeType,
  listWorkspaceFilesRecursive,
  NativeAgentRuntimeService,
} from './native-agent-runtime.service.js';
import { NativeSandboxManager, type ManagedSandboxHandle } from './sandbox-manager.js';
import type { NativeSandboxMode } from './sandbox-policy.js';
import { NativeSessionStateStore } from './session-store.js';

function isTextMime(mimeType: string): boolean {
  return mimeType.startsWith('text/') || mimeType === 'application/json';
}

function buildStructuredOutputHint(request: AgentInvocationRequest): string {
  return request.outputSchema && request.outputSchema.length > 0
    ? `请严格只输出一个 JSON 对象，必须包含以下字段：${request.outputSchema.map((f) => `${f.key} (${f.type})`).join(', ')}。`
    : '';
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
    @Optional() private readonly runtimeService?: NativeAgentRuntimeService,
    @Optional() private readonly modelsService?: ModelsService,
  ) {}

  private resolveRuntime(): NativeAgentRuntimeService {
    return (
      this.runtimeService ??
      new NativeAgentRuntimeService(
        this.db,
        this.modelAdapter,
        this.agentFactory,
        this.capabilityAssembler,
        this.connectorRegistry,
        this.modelsService,
      )
    );
  }

  private async exportWorkspaceArtifacts(params: {
    workspaceDir: string;
    request: AgentInvocationRequest;
    allowedDownstreamAgents?: string[];
    parentArtifactIds: string[];
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void;
  }): Promise<AgentArtifactPayload[]> {
    if (!this.artifactService) return [];
    const files = await listWorkspaceFilesRecursive(path.join(params.workspaceDir, 'outputs'));
    const payloads: AgentArtifactPayload[] = [];
    for (const relPath of files) {
      const absPath = path.join(params.workspaceDir, 'outputs', relPath);
      const bytes = new Uint8Array(await fs.readFile(absPath));
      const mimeType = inferWorkspaceMimeType(relPath);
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

      // 统一从 Agent 注册表加载配置（与主 Agent / Playground 共用同一解析器）
      const runtime = this.resolveRuntime();
      const agentDef =
        (await runtime.resolveAgent(request.agentId)) ??
        runtime.createFallbackAgentConfig(request.agentId);
      const resolved = options?.modelOverride
        ? {
            model: options.modelOverride,
            modelName: options.modelNameOverride ?? 'custom-model',
            baseUrl: '',
            modelSettings: {},
          }
        : await runtime.resolveModel(agentDef.modelConfigId);

      const workspaceDir = runtime.resolveWorkspace(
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

      const agentForPrompt =
        agentDef.systemPrompt.trim().length > 0
          ? agentDef
          : {
              ...agentDef,
              systemPrompt: `你是智能体 ${request.agentId}，请准确完成任务。`,
            };
      const instructions = runtime.composeInstructions(agentForPrompt, {
        workspaceDir,
        structuredOutputHint: buildStructuredOutputHint(request),
      });

      const sdkSession =
        request.sessionCode && this.sessionStore
          ? this.sessionStore.createSessionHandle(request.sessionCode)
          : undefined;

      const userPrompt = [
        request.instruction,
        Object.keys(request.inputs).length > 0
          ? `\n输入参数：\n${JSON.stringify(request.inputs, null, 2)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const { stream, visibleText } = await runtime.runAgent({
        agent: agentDef,
        model: resolved,
        instructions,
        workspaceDir,
        input: userPrompt,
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
        ...(useSandbox
          ? {
              capabilityProfile: {
                enableFilesystem: options?.enableFilesystem ?? useSandbox,
                enableShell: options?.enableShell ?? useSandbox,
                ...(options?.skillDirectories
                  ? { skillDirectories: options.skillDirectories }
                  : {}),
              },
            }
          : {}),
        context: {
          STUDIO_RUN_ID: request.runId,
          STUDIO_NODE_ID: request.nodeId,
          STUDIO_AGENT_ID: request.agentId,
        },
        consume: async (runStream) => {
          const pumped = await pumpAgentStreamEvents(runStream, onEvent);
          await runStream.completed;
          return { stream: runStream, visibleText: pumped.visibleText };
        },
      });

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
