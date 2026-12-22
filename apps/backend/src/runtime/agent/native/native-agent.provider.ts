import crypto from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Runner, type Model } from '@openai/agents-core';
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
import { STUDIO_DB } from '../../../modules/studio.tokens.js';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeArtifactService } from './artifact-storage.service.js';
import { NativeCapabilityAssembler } from './capability-assembler.js';
import {
  classifyRuntimeError,
  extractUsageMetrics,
  pumpAgentStreamEvents,
} from './event-adapter.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeSandboxManager, type ManagedSandboxHandle } from './sandbox-manager.js';
import type { NativeSandboxMode } from './sandbox-policy.js';
import { NativeSessionStateStore } from './session-store.js';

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
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to raw text wrapper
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
    properties[field.key] =
      field.jsonSchema && typeof field.jsonSchema === 'object'
        ? field.jsonSchema
        : { type: field.type === 'number' ? 'number' : field.type === 'boolean' ? 'boolean' : 'string' };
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
  ) {}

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

      const resolved = options?.modelOverride
        ? {
            model: options.modelOverride,
            modelName: options.modelNameOverride ?? 'custom-model',
            modelSettings: {},
          }
        : this.modelAdapter.resolveModel();

      const useSandbox = Boolean(
        this.sandboxManager &&
          (options?.sandboxMode ||
            options?.enableFilesystem ||
            options?.enableShell ||
            (options?.skillDirectories && options.skillDirectories.length > 0)),
      );

      let extraEntries: Record<string, Entry> | undefined;
      const parentArtifactIds: string[] = [];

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
          parentArtifactIds.push(...built.records.map((r) => r.id));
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

      const assembled = this.capabilityAssembler?.assemble({
        enableFilesystem: options?.enableFilesystem ?? useSandbox,
        enableShell: options?.enableShell ?? useSandbox,
        ...(options?.skillDirectories ? { skillDirectories: options.skillDirectories } : {}),
      });

      const agent = this.agentFactory.createAgent({
        name: request.agentId,
        instructions: buildStructuredOutputPrompt(request),
        model: resolved.model,
        modelSettings: resolved.modelSettings,
        ...(useSandbox && assembled?.capabilities.length
          ? { capabilities: assembled.capabilities }
          : {}),
        ...(assembled?.outputGuardrails.length
          ? { outputGuardrails: assembled.outputGuardrails }
          : {}),
      });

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

      const stream = await runner.run(agent, userPrompt, {
        stream: true,
        maxTurns: 8,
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
