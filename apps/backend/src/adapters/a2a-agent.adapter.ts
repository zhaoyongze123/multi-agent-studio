import crypto from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Role, TaskState, type Part, type SendMessageRequest } from '@a2a-js/sdk';
import { ClientFactory, DefaultAgentCardResolver } from '@a2a-js/sdk/client';
import { Ajv } from 'ajv';
import type {
  AgentAdapter,
  AgentArtifactPayload,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
} from '@studio/agent-protocol';
import { AgentToolEventSchema, STUDIO_TOOL_EVENT_METADATA_KEY } from '@studio/agent-protocol';
import type { VariableDef } from '@studio/workflow-dsl';

interface DiscoveredAgentEntry {
  agentId: string;
  name: string;
  description: string;
  cardUrl: string;
  baseUrl: string;
  model?: string;
  systemPrompt?: string;
}

export class AgentInvocationCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentInvocationCancelledError';
  }
}

export class AgentInvocationTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentInvocationTimeoutError';
  }
}

interface ActiveRunTask {
  agentId: string;
  taskId: string;
  cancel: () => Promise<void>;
}

@Injectable()
export class A2AAgentAdapter implements AgentAdapter {
  readonly source = 'a2a-test' as const;
  private readonly factory = new ClientFactory();
  private readonly cardResolver = new DefaultAgentCardResolver();
  private readonly ajv = new Ajv({ allErrors: true, strict: false });
  private readonly activeTasksByRun = new Map<string, Set<ActiveRunTask>>();

  constructor(
    private readonly testServiceBaseUrl: string = process.env.A2A_TEST_SERVICE_URL ??
      'http://127.0.0.1:4100',
  ) {}

  private serviceHeaders(extra?: Record<string, string>): Record<string, string> {
    const token = process.env.AGENT_TEST_SERVICE_TOKEN?.trim();
    return {
      ...(extra ?? {}),
      ...(token ? { 'x-internal-service-token': token } : {}),
    };
  }

  async cancelRunTasks(runId: string): Promise<void> {
    const tasks = this.activeTasksByRun.get(runId);
    if (!tasks || tasks.size === 0) return;
    const results = await Promise.allSettled(Array.from(tasks).map((t) => t.cancel()));
    const failures = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
    if (failures.length > 0) {
      throw new Error(`Remote A2A task cancellation failed: ${failures.join('; ')}`);
    }
  }

  async listAgents(): Promise<AgentDescriptor[]> {
    const res = await fetch(`${this.testServiceBaseUrl}/agents`);
    if (!res.ok) {
      throw new Error(`Failed to list A2A test agents: HTTP ${res.status}`);
    }
    const body = (await res.json()) as { agents: DiscoveredAgentEntry[] };
    const descriptors: AgentDescriptor[] = [];

    for (const entry of body.agents) {
      const card = await this.cardResolver.resolve(entry.cardUrl, '');
      descriptors.push({
        agentId: entry.agentId,
        name: card.name,
        description: card.description,
        source: 'a2a-test',
        capabilities: (card.skills ?? []).map((s) => s.name),
        streaming: Boolean(card.capabilities?.streaming),
        endpointUrl: entry.baseUrl,
        ...(entry.model ? { model: entry.model } : {}),
        ...(entry.systemPrompt ? { systemPrompt: entry.systemPrompt } : {}),
      });
    }
    return descriptors;
  }

  async registerLlmAgent(payload: Record<string, unknown>): Promise<{
    agentId: string;
    name: string;
    description: string;
    capabilities: string[];
    source: string;
    endpointUrl: string;
  }> {
    const res = await fetch(`${this.testServiceBaseUrl}/llm-agents`, {
      method: 'POST',
      headers: this.serviceHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${text}`);
    }
    const parsed = JSON.parse(text) as {
      agent: {
        agentId: string;
        name: string;
        description: string;
        capabilities: string[];
        source: string;
        endpointUrl: string;
      };
    };
    return parsed.agent;
  }

  async deleteLlmAgent(agentId: string): Promise<void> {
    const res = await fetch(
      `${this.testServiceBaseUrl}/llm-agents/${encodeURIComponent(agentId)}`,
      { method: 'DELETE', headers: this.serviceHeaders() },
    );
    if (!res.ok && res.status !== 404) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status} ${text}`);
    }
  }

  async invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult> {
    const agentCardUrl = `${this.testServiceBaseUrl}/agents/${request.agentId}/.well-known/agent-card.json`;
    const client = await this.factory.createFromUrl(agentCardUrl, '');

    const parts: Part[] = [
      {
        content: { $case: 'text', value: request.instruction },
        filename: '',
        mediaType: 'text/plain',
        metadata: undefined,
      },
      {
        content: { $case: 'data', value: request.inputs },
        filename: '',
        mediaType: 'application/json',
        metadata: undefined,
      },
    ];

    const params: SendMessageRequest = {
      message: {
        messageId: crypto.randomUUID(),
        contextId: request.sessionCode,
        taskId: '',
        role: Role.ROLE_USER,
        parts,
        metadata: {
          idempotencyKey: request.idempotencyKey,
          runId: request.runId,
          nodeId: request.nodeId,
          attempt: request.attempt,
          artifacts: request.artifacts,
        },
        extensions: [],
        referenceTaskIds: [],
      },
      configuration: {
        acceptedOutputModes: ['application/json', 'text/plain'],
        taskPushNotificationConfig: undefined,
        historyLength: undefined,
        returnImmediately: false,
      },
      metadata: undefined,
      tenant: '',
    };

    let taskId = '';
    let acceptedTaskId = '';
    let completed = false;
    let receivedMessage = false;
    let contextId = request.sessionCode;
    let rawText = '';
    let failureText = '';
    let structuredOutput: Record<string, unknown> | undefined;
    const artifacts: AgentArtifactPayload[] = [];
    let abortReason: 'timeout' | 'cancelled' | null = null;
    let rejectAbort: ((err: Error) => void) | null = null;
    const abortPromise = new Promise<never>((_resolve, reject) => {
      rejectAbort = reject;
    });

    const triggerAbort = async (reason: 'timeout' | 'cancelled') => {
      if (abortReason) return;
      abortReason = reason;
      let cancelError: Error | null = taskId
        ? null
        : new Error('Remote task ID not yet known; cancellation cannot be confirmed');
      if (taskId) {
        try {
          await client.cancelTask({ id: taskId, tenant: '', metadata: undefined });
        } catch (err) {
          cancelError = err instanceof Error ? err : new Error(String(err));
        }
      }
      rejectAbort?.(
        reason === 'timeout'
          ? new AgentInvocationTimeoutError(
              `A2A agent ${request.agentId} timed out after ${request.timeoutMs}ms`,
            )
          : new AgentInvocationCancelledError(`A2A agent ${request.agentId} cancelled`),
      );
      if (cancelError) {
        throw cancelError;
      }
    };

    const activeTask: ActiveRunTask = {
      agentId: request.agentId,
      get taskId() {
        return taskId;
      },
      cancel: () => triggerAbort('cancelled'),
    };
    let runSet = this.activeTasksByRun.get(request.runId);
    if (!runSet) {
      runSet = new Set<ActiveRunTask>();
      this.activeTasksByRun.set(request.runId, runSet);
    }
    runSet.add(activeTask);

    const timeoutMs =
      typeof request.timeoutMs === 'number' && request.timeoutMs > 0 ? request.timeoutMs : 0;
    const timeoutHandle =
      timeoutMs > 0
        ? setTimeout(() => {
            void triggerAbort('timeout').catch((err) => {
              console.error(
                `[A2AAgentAdapter] timeout cancelTask failed for ${request.agentId}:`,
                err,
              );
            });
          }, timeoutMs)
        : null;

    const stream = client.sendMessageStream(params);
    const iterator = stream[Symbol.asyncIterator]();

    try {
      while (true) {
        const nextResult = await Promise.race([iterator.next(), abortPromise]);
        if (nextResult.done) break;
        const chunk = nextResult.value;
        const payload = chunk.payload;
        if (!payload) continue;

        if (payload.$case === 'task') {
          taskId = payload.value.id;
          contextId = payload.value.contextId || contextId;
          if (payload.value.status?.state === TaskState.TASK_STATE_COMPLETED) completed = true;
          if (taskId && acceptedTaskId !== taskId) {
            acceptedTaskId = taskId;
            await onEvent?.({ type: 'accepted', taskId, contextId });
          }
        } else if (payload.$case === 'statusUpdate') {
          const update = payload.value;
          taskId = update.taskId || taskId;
          contextId = update.contextId || contextId;
          if (taskId && acceptedTaskId !== taskId) {
            acceptedTaskId = taskId;
            await onEvent?.({ type: 'accepted', taskId, contextId });
          }
          const state = update.status?.state;
          const msg = update.status?.message;
          const failureState =
            state === TaskState.TASK_STATE_FAILED ||
            state === TaskState.TASK_STATE_REJECTED ||
            state === TaskState.TASK_STATE_INPUT_REQUIRED ||
            state === TaskState.TASK_STATE_AUTH_REQUIRED;

          if (msg) {
            for (const part of msg.parts ?? []) {
              if (part.content?.$case === 'text') {
                // 终态失败消息承载真实错误原因，不能与已流式汇报正文混写，避免错误提示只显示报告片段。
                if (failureState) {
                  failureText += part.content.value;
                  continue;
                }
                rawText += part.content.value;
                if (state === TaskState.TASK_STATE_WORKING) {
                  await onEvent?.({ type: 'delta', text: part.content.value });
                }
              } else if (part.content?.$case === 'data' && part.content.value) {
                if (part.metadata?.[STUDIO_TOOL_EVENT_METADATA_KEY] === true) {
                  const parsed = AgentToolEventSchema.safeParse(part.content.value);
                  if (parsed.success) await onEvent?.(parsed.data);
                  continue;
                }
                if (typeof part.content.value === 'object' && !Array.isArray(part.content.value)) {
                  structuredOutput = part.content.value as Record<string, unknown>;
                }
              }
            }
          }

          if (state === TaskState.TASK_STATE_WORKING) {
            await onEvent?.({ type: 'status', state: 'working' });
          } else if (state === TaskState.TASK_STATE_COMPLETED) {
            completed = true;
            await onEvent?.({ type: 'status', state: 'completed' });
          } else if (state === TaskState.TASK_STATE_CANCELED) {
            await onEvent?.({ type: 'status', state: 'failed' });
            throw new AgentInvocationCancelledError(`A2A agent ${request.agentId} cancelled`);
          } else if (failureState) {
            await onEvent?.({ type: 'status', state: 'failed' });
            const detail = failureText.trim() || rawText.trim() || `task state ${state}`;
            throw new Error(`A2A agent ${request.agentId} failed: ${detail.slice(0, 500)}`);
          }
        } else if (payload.$case === 'artifactUpdate') {
          const art = payload.value.artifact;
          if (art) {
            const textContent = (art.parts ?? [])
              .map((p) => (p.content?.$case === 'text' ? p.content.value : ''))
              .join('');
            const version =
              typeof art.metadata?.version === 'number' ? art.metadata.version : request.attempt;
            const mimeType =
              typeof art.metadata?.mimeType === 'string' ? art.metadata.mimeType : 'text/markdown';
            const artifactPayload: AgentArtifactPayload = {
              name: art.name || `artifact-${request.nodeId}.md`,
              mimeType,
              content: textContent,
              version,
            };
            artifacts.push(artifactPayload);
            await onEvent?.({ type: 'artifact', artifact: artifactPayload });
          }
        } else if (payload.$case === 'message') {
          receivedMessage = true;
          for (const part of payload.value.parts ?? []) {
            if (part.content?.$case === 'text') {
              rawText += part.content.value;
              await onEvent?.({ type: 'delta', text: part.content.value });
            } else if (
              part.content?.$case === 'data' &&
              part.content.value &&
              typeof part.content.value === 'object'
            ) {
              structuredOutput = part.content.value as Record<string, unknown>;
            }
          }
        }
      }
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      await iterator.return?.().catch(() => undefined);
      runSet.delete(activeTask);
      if (runSet.size === 0) {
        this.activeTasksByRun.delete(request.runId);
      }
    }

    if (!completed && (taskId || !receivedMessage)) {
      throw new Error('A2A stream ended without a confirmed terminal result');
    }
    const parsedOutput = structuredOutput ?? this.tryParseJson(rawText);
    if (request.outputSchema && request.outputSchema.length > 0) {
      this.validateOutputSchema(parsedOutput, request.outputSchema, request.agentId);
    }

    return {
      taskId,
      contextId,
      output: parsedOutput,
      rawText,
      artifacts,
    };
  }

  private tryParseJson(text: string): Record<string, unknown> {
    const trimmed = text.trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Fallback below
      }
    }
    return { text: trimmed };
  }

  private validateOutputSchema(
    output: Record<string, unknown>,
    schemaDefs: VariableDef[],
    agentId: string,
  ): void {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const def of schemaDefs) {
      const jsonType = def.type === 'file_ref' || def.type === 'artifact_ref' ? 'string' : def.type;
      properties[def.key] = { type: jsonType };
      if (def.required) required.push(def.key);
    }

    const validate = this.ajv.compile({
      type: 'object',
      properties,
      required,
      additionalProperties: true,
    });

    if (!validate(output)) {
      const msg = this.ajv.errorsText(validate.errors);
      throw new Error(`Agent ${agentId} output failed schema validation: ${msg}`);
    }
  }
}
