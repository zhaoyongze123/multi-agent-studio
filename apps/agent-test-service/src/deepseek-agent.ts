import crypto from 'node:crypto';
import OpenAI from 'openai';
import {
  AgentToolEventSchema,
  ProtocolStreamSanitizer,
  STUDIO_TOOL_EVENT_METADATA_KEY,
  type AgentStreamEvent,
  type SandboxSkillDto,
} from '@studio/agent-protocol';
import type { AgentSdkRuntime, SdkToolProfile } from './runtime/agent-sdk-runtime.js';
import { Role, TaskState, type Message, type Part } from '@a2a-js/sdk';
import {
  AgentEvent,
  type AgentExecutor,
  type ExecutionEventBus,
  type RequestContext,
} from '@a2a-js/sdk/server';
import {
  createSafeModelFetch,
  resolveProviderApiKey,
  validateSafeModelBaseUrl,
} from './url-security.js';

export interface LlmAgentConfig {
  agentId: string;
  name: string;
  description: string;
  baseUrl?: string;
  apiKey?: string;
  model: string;
  systemPrompt: string;
  temperature?: number;
  maxTokens?: number;
  skills?: string[];
  /** Server-owned preset policy; never accepted from dynamic registration. */
  sdkToolProfile?: SdkToolProfile;
  /** Sandbox 配置快照授权的工具名列表（仅由服务端同步时注入，不接受外部注册请求传入） */
  allowedToolNames?: readonly string[];
  /** Sandbox 配置快照加载的 Markdown Skills（仅由服务端同步时注入） */
  loadedSkills?: readonly SandboxSkillDto[];
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const MAX_CONTEXT_MESSAGES = 12;
const MAX_CONTEXT_ENTRIES = 200;
const CONTEXT_TTL_MS = 30 * 60 * 1000;

export async function streamOpenAIChatCompletion(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onDelta?: (delta: string) => void;
}): Promise<{ content: string; finishReason: string }> {
  const safeBaseUrl = await validateSafeModelBaseUrl(params.baseUrl);
  const client = new OpenAI({
    apiKey: params.apiKey,
    baseURL: safeBaseUrl,
    timeout: params.timeoutMs ?? 60_000,
    maxRetries: 0,
    fetch: createSafeModelFetch(),
  });

  const stream = await client.chat.completions.create(
    {
      model: params.model || 'deepseek-chat',
      messages: params.messages,
      stream: true,
      ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
      ...(typeof params.maxTokens === 'number' ? { max_tokens: params.maxTokens } : {}),
    },
    {
      signal: params.signal,
    },
  );

  let fullText = '';
  let finishReason: string | null = null;
  const sanitizer = new ProtocolStreamSanitizer();

  for await (const chunk of stream) {
    if (params.signal?.aborted) {
      throw new Error('LLM stream aborted');
    }
    const choice = chunk.choices?.[0];
    if (choice?.finish_reason) {
      finishReason = choice.finish_reason;
    }
    const delta = choice?.delta?.content;
    if (typeof delta === 'string' && delta.length > 0) {
      const cleanDelta = sanitizer.push(delta);
      if (cleanDelta.length > 0) {
        fullText += cleanDelta;
        params.onDelta?.(cleanDelta);
      }
    }
  }

  const tail = sanitizer.flush();
  if (tail.length > 0) {
    fullText += tail;
    params.onDelta?.(tail);
  }

  if (!finishReason) {
    throw new Error('LLM stream ended prematurely without finish_reason');
  }

  return { content: fullText, finishReason };
}

function makeAgentMessage(contextId: string, taskId: string, parts: Part[]): Message {
  return {
    messageId: crypto.randomUUID(),
    contextId,
    taskId,
    role: Role.ROLE_AGENT,
    parts,
    metadata: undefined,
    extensions: [],
    referenceTaskIds: [],
  };
}

function extractUserInstruction(msg: Message): { text: string; inputs: Record<string, unknown> } {
  const texts: string[] = [];
  let inputs: Record<string, unknown> = {};
  for (const part of msg.parts ?? []) {
    if (part.content?.$case === 'text' && typeof part.content.value === 'string') {
      texts.push(part.content.value);
    } else if (
      part.content?.$case === 'data' &&
      part.content.value &&
      typeof part.content.value === 'object' &&
      !Array.isArray(part.content.value)
    ) {
      inputs = part.content.value as Record<string, unknown>;
    }
  }
  return { text: texts.join('\n').trim(), inputs };
}

function tryExtractJson(text: string): Record<string, unknown> | null {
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
      return null;
    }
  }
  return null;
}

/**
 * 基于 OpenAI-compatible Chat Completions SSE 协议的真实大模型 A2A AgentExecutor。
 * 支持 DeepSeek (https://api.deepseek.com) 等兼容接口，按 contextId 维护多轮对话记忆。
 */
export class DeepSeekLlmAgentExecutor implements AgentExecutor {
  private readonly contextHistory = new Map<
    string,
    { messages: ChatMessage[]; updatedAt: number }
  >();
  private readonly activeTasks = new Map<
    string,
    { controller: AbortController; contextId: string }
  >();

  constructor(
    private readonly config: LlmAgentConfig,
    private readonly sdkRuntime?: AgentSdkRuntime,
  ) {}

  private pruneContextHistory(nowMs: number): void {
    for (const [key, entry] of this.contextHistory.entries()) {
      if (nowMs - entry.updatedAt > CONTEXT_TTL_MS) {
        this.contextHistory.delete(key);
      }
    }
    while (this.contextHistory.size > MAX_CONTEXT_ENTRIES) {
      const oldestKey = this.contextHistory.keys().next().value;
      if (!oldestKey) break;
      this.contextHistory.delete(oldestKey);
    }
  }

  async execute(requestContext: RequestContext, eventBus: ExecutionEventBus): Promise<void> {
    const { taskId, contextId, userMessage } = requestContext;
    const now = () => new Date().toISOString();

    eventBus.publish(
      AgentEvent.task({
        id: taskId,
        contextId,
        status: {
          state: TaskState.TASK_STATE_SUBMITTED,
          message: undefined,
          timestamp: now(),
        },
        artifacts: [],
        history: [userMessage],
        metadata: undefined,
      }),
    );

    let apiKey: string;
    let baseUrl: string;
    try {
      baseUrl = await validateSafeModelBaseUrl(
        this.config.baseUrl || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      );
      apiKey = resolveProviderApiKey(baseUrl, this.config.apiKey);
    } catch (secErr) {
      const msg = secErr instanceof Error ? secErr.message : String(secErr);
      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: TaskState.TASK_STATE_FAILED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: {
                  $case: 'text',
                  value: `[${this.config.agentId}] 模型地址或凭证校验失败: ${msg}`,
                },
                filename: '',
                mediaType: 'text/plain',
                metadata: undefined,
              },
            ]),
            timestamp: now(),
          },
          metadata: undefined,
        }),
      );
      eventBus.finished();
      return;
    }

    if (!apiKey) {
      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: TaskState.TASK_STATE_FAILED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: {
                  $case: 'text',
                  value: `[${this.config.agentId}] 未配置 LLM API Key（请在 Agent 配置或服务端 DEEPSEEK_API_KEY 中提供）`,
                },
                filename: '',
                mediaType: 'text/plain',
                metadata: undefined,
              },
            ]),
            timestamp: now(),
          },
          metadata: undefined,
        }),
      );
      eventBus.finished();
      return;
    }

    const { text, inputs } = extractUserInstruction(userMessage);
    const hasInputs = Object.keys(inputs).length > 0;
    const userPrompt = hasInputs
      ? `${text || '请处理以下业务输入：'}\n\n输入参数 JSON：\n${JSON.stringify(inputs, null, 2)}`
      : text || '请开始执行任务。';

    const nowMs = Date.now();
    this.pruneContextHistory(nowMs);
    const history = this.contextHistory.get(contextId)?.messages ?? [];
    const messages: ChatMessage[] = [
      ...(this.config.systemPrompt.trim()
        ? [{ role: 'system' as const, content: this.config.systemPrompt.trim() }]
        : []),
      ...history.slice(-MAX_CONTEXT_MESSAGES),
      { role: 'user' as const, content: userPrompt },
    ];

    const controller = new AbortController();
    this.activeTasks.set(taskId, { controller, contextId });

    try {
      const publishWorking = (part: Part) => {
        if (controller.signal.aborted) return;
        eventBus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state: TaskState.TASK_STATE_WORKING,
              message: makeAgentMessage(contextId, taskId, [part]),
              timestamp: now(),
            },
            metadata: undefined,
          }),
        );
      };
      const onDelta = (delta: string) =>
        publishWorking({
          content: { $case: 'text', value: delta },
          filename: '',
          mediaType: 'text/plain',
          metadata: undefined,
        });
      const onSdkEvent = (event: AgentStreamEvent) => {
        if (controller.signal.aborted) return;
        if (event.type === 'delta') onDelta(event.text);
        else if (event.type === 'tool_started' || event.type === 'tool_completed') {
          const value = AgentToolEventSchema.parse(event);
          publishWorking({
            content: { $case: 'data', value },
            filename: '',
            mediaType: 'application/json',
            metadata: { [STUDIO_TOOL_EVENT_METADATA_KEY]: true },
          });
        } else if (event.type === 'artifact') {
          eventBus.publish(
            AgentEvent.artifactUpdate({
              taskId,
              contextId,
              artifact: {
                artifactId: crypto.randomUUID(),
                name: event.artifact.name,
                description: 'Generated by the isolated Agent SDK test service',
                parts: [
                  {
                    content: { $case: 'text', value: event.artifact.content },
                    filename: event.artifact.name,
                    mediaType: event.artifact.mimeType,
                    metadata: undefined,
                  },
                ],
                metadata: {
                  version: event.artifact.version ?? 1,
                  mimeType: event.artifact.mimeType,
                },
                extensions: [],
              },
              append: false,
              lastChunk: true,
              metadata: undefined,
            }),
          );
        }
      };
      const result = this.sdkRuntime
        ? await this.sdkRuntime.execute({
            config: this.config,
            baseUrl,
            apiKey,
            messages,
            runId:
              typeof userMessage.metadata?.runId === 'string' && userMessage.metadata.runId
                ? userMessage.metadata.runId
                : contextId,
            signal: controller.signal,
            onEvent: onSdkEvent,
            ...(this.config.allowedToolNames !== undefined
              ? { allowedToolNames: this.config.allowedToolNames }
              : {}),
            ...(this.config.loadedSkills !== undefined
              ? { loadedSkills: this.config.loadedSkills }
              : {}),
          })
        : await streamOpenAIChatCompletion({
            baseUrl,
            apiKey,
            model: this.config.model || 'deepseek-chat',
            messages,
            temperature: this.config.temperature,
            maxTokens: this.config.maxTokens,
            signal: controller.signal,
            onDelta,
          });
      const { content: fullText, finishReason } = result;

      if (controller.signal.aborted) {
        throw new Error('Task cancelled during execution');
      }

      if (finishReason !== 'stop') {
        throw new Error(`模型输出未正常完成 (finish_reason=${finishReason})`);
      }

      const trimmedText = fullText.trim();
      const parsedJson = tryExtractJson(fullText);
      const looksLikeJson =
        trimmedText.startsWith('{') ||
        trimmedText.startsWith('```json') ||
        trimmedText.includes('{\n');
      if (looksLikeJson && !parsedJson) {
        throw new Error('模型返回了不完整的结构化 JSON 输出');
      }

      const nextHistory: ChatMessage[] = [
        ...history,
        { role: 'user' as const, content: userPrompt },
        { role: 'assistant' as const, content: fullText },
      ].slice(-MAX_CONTEXT_MESSAGES);
      this.contextHistory.set(contextId, { messages: nextHistory, updatedAt: Date.now() });

      const structuredOutput: Record<string, unknown> = {
        ...(parsedJson ?? {}),
        summary:
          typeof parsedJson?.summary === 'string'
            ? parsedJson.summary
            : fullText.trim().slice(0, 500),
        content: fullText,
        model: this.config.model || 'deepseek-chat',
        finishReason,
      };

      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: TaskState.TASK_STATE_COMPLETED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: { $case: 'text', value: fullText },
                filename: '',
                mediaType: 'text/plain',
                metadata: undefined,
              },
              {
                content: { $case: 'data', value: structuredOutput },
                filename: '',
                mediaType: 'application/json',
                metadata: undefined,
              },
            ]),
            timestamp: now(),
          },
          metadata: undefined,
        }),
      );
      eventBus.finished();
    } catch (err) {
      const isCancelled = controller.signal.aborted;
      const msg = err instanceof Error ? err.message : String(err);
      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: isCancelled ? TaskState.TASK_STATE_CANCELED : TaskState.TASK_STATE_FAILED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: {
                  $case: 'text',
                  value: isCancelled
                    ? `[${this.config.agentId}] 任务已取消`
                    : `[${this.config.agentId}] 调用失败: ${msg}`,
                },
                filename: '',
                mediaType: 'text/plain',
                metadata: undefined,
              },
            ]),
            timestamp: now(),
          },
          metadata: undefined,
        }),
      );
      eventBus.finished();
    } finally {
      this.activeTasks.delete(taskId);
    }
  }

  async cancelTask(taskId: string, eventBus: ExecutionEventBus): Promise<void> {
    const active = this.activeTasks.get(taskId);
    if (active) {
      active.controller.abort();
    }
    eventBus.publish(
      AgentEvent.statusUpdate({
        taskId,
        contextId: active?.contextId ?? taskId,
        status: {
          state: TaskState.TASK_STATE_CANCELED,
          message: undefined,
          timestamp: new Date().toISOString(),
        },
        metadata: undefined,
      }),
    );
    eventBus.finished();
  }
}
