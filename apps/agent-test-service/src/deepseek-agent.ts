import crypto from 'node:crypto';
import {
  Role,
  TaskState,
  type Message,
  type Part,
} from '@a2a-js/sdk';
import {
  AgentEvent,
  type AgentExecutor,
  type ExecutionEventBus,
  type RequestContext,
} from '@a2a-js/sdk/server';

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
  fallbackOutput?: Record<string, unknown>;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const MAX_CONTEXT_MESSAGES = 12;

export async function streamOpenAIChatCompletion(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  onDelta?: (delta: string) => void;
}): Promise<{ content: string; finishReason: string }> {
  const cleanBase = params.baseUrl.trim().replace(/\/+$/, '');
  const response = await fetch(`${cleanBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model || 'deepseek-chat',
      messages: params.messages,
      stream: true,
      ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
      ...(typeof params.maxTokens === 'number' ? { max_tokens: params.maxTokens } : {}),
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`LLM API HTTP ${response.status}: ${errText.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let finishReason = 'stop';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;

      try {
        const chunk = JSON.parse(dataStr) as {
          choices?: Array<{
            delta?: { content?: string };
            finish_reason?: string | null;
          }>;
        };
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          fullText += delta;
          params.onDelta?.(delta);
        }
      } catch {
        // ignore malformed SSE chunk
      }
    }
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
  private readonly contextHistory = new Map<string, ChatMessage[]>();

  constructor(private readonly config: LlmAgentConfig) {}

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

    const apiKey = (this.config.apiKey || process.env.DEEPSEEK_API_KEY || '').trim();
    const baseUrl = (
      this.config.baseUrl ||
      process.env.DEEPSEEK_BASE_URL ||
      'https://api.deepseek.com'
    )
      .trim()
      .replace(/\/+$/, '');

    if (!apiKey) {
      if (this.config.fallbackOutput) {
        const fallback = this.config.fallbackOutput;
        const summary =
          typeof fallback.summary === 'string'
            ? fallback.summary
            : `[${this.config.agentId}] 已按预设能力规则完成处理。`;
        eventBus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state: TaskState.TASK_STATE_COMPLETED,
              message: makeAgentMessage(contextId, taskId, [
                {
                  content: { $case: 'text', value: summary },
                  filename: '',
                  mediaType: 'text/plain',
                  metadata: undefined,
                },
                {
                  content: { $case: 'data', value: { ...fallback, summary } },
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
        return;
      }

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

    const history = this.contextHistory.get(contextId) ?? [];
    const messages: ChatMessage[] = [
      ...(this.config.systemPrompt.trim()
        ? [{ role: 'system' as const, content: this.config.systemPrompt.trim() }]
        : []),
      ...history.slice(-MAX_CONTEXT_MESSAGES),
      { role: 'user' as const, content: userPrompt },
    ];

    try {
      const { content: fullText, finishReason } = await streamOpenAIChatCompletion({
        baseUrl,
        apiKey,
        model: this.config.model || 'deepseek-chat',
        messages,
        temperature: this.config.temperature,
        maxTokens: this.config.maxTokens,
        onDelta: (delta) => {
          eventBus.publish(
            AgentEvent.statusUpdate({
              taskId,
              contextId,
              status: {
                state: TaskState.TASK_STATE_WORKING,
                message: makeAgentMessage(contextId, taskId, [
                  {
                    content: { $case: 'text', value: delta },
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
        },
      });

      const nextHistory: ChatMessage[] = [
        ...history,
        { role: 'user' as const, content: userPrompt },
        { role: 'assistant' as const, content: fullText },
      ].slice(-MAX_CONTEXT_MESSAGES);
      this.contextHistory.set(contextId, nextHistory);

      const parsedJson = tryExtractJson(fullText);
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
      const msg = err instanceof Error ? err.message : String(err);
      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: TaskState.TASK_STATE_FAILED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: { $case: 'text', value: `[${this.config.agentId}] 调用失败: ${msg}` },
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
    }
  }

  async cancelTask(): Promise<void> {
    // No external cancel needed
  }
}
