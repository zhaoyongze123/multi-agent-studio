import { afterEach, describe, expect, it, vi } from 'vitest';
import { Role, TaskState, type Part } from '@a2a-js/sdk';
import type { AgentExecutionEvent, ExecutionEventBus, RequestContext } from '@a2a-js/sdk/server';
import { TEST_AGENT_PROFILES } from './agents.js';
import { DeepSeekLlmAgentExecutor } from './deepseek-agent.js';
import { PRESET_LLM_AGENT_CONFIGS } from './main.js';
import {
  ModelUrlSecurityError,
  resolveProviderApiKey,
  validateSafeModelBaseUrl,
} from './url-security.js';

function createMockEventBus(): { events: AgentExecutionEvent[]; bus: ExecutionEventBus } {
  const events: AgentExecutionEvent[] = [];
  const bus: ExecutionEventBus = {
    publish: (ev) => {
      events.push(ev);
    },
    finished: () => {},
    on: () => bus,
    off: () => bus,
    once: () => bus,
    removeAllListeners: () => bus,
  };
  return { events, bus };
}

describe('DeepSeekLlmAgentExecutor', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('streams OpenAI-compatible SSE chunks and emits completed structured output', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"你好，"},"finish_reason":null}]}\n\n',
          ),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"已完成分析。"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
          ),
        );
        controller.close();
      },
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(sseBody, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );

    const executor = new DeepSeekLlmAgentExecutor({
      agentId: 'ds-unit-agent',
      name: 'DeepSeek 测试',
      description: '单元测试',
      baseUrl: 'https://api.deepseek.com',
      apiKey: 'sk-mock-unit-only',
      model: 'deepseek-chat',
      systemPrompt: '你是助手',
    });

    const { events, bus } = createMockEventBus();
    const ctx = {
      taskId: 'task_1',
      contextId: 'ctx_1',
      userMessage: {
        messageId: 'm_1',
        contextId: 'ctx_1',
        taskId: 'task_1',
        role: Role.ROLE_USER,
        parts: [
          {
            content: { $case: 'text', value: '请分析测试数据' },
            filename: '',
            mediaType: 'text/plain',
            metadata: undefined,
          },
        ],
        metadata: undefined,
        extensions: [],
        referenceTaskIds: [],
      },
    } as unknown as RequestContext;

    await executor.execute(ctx, bus);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const statusEvents = events as Array<{
      kind?: string;
      data?: { status?: { state: TaskState; message?: { parts: Part[] } } };
    }>;
    const workingEvents = statusEvents.filter(
      (e) => e.kind === 'statusUpdate' && e.data?.status?.state === TaskState.TASK_STATE_WORKING,
    );
    expect(workingEvents).toHaveLength(2);

    const completed = statusEvents.find(
      (e) => e.kind === 'statusUpdate' && e.data?.status?.state === TaskState.TASK_STATE_COMPLETED,
    );
    expect(completed).toBeDefined();
    const dataPart = completed?.data?.status?.message?.parts.find(
      (p) => p.content?.$case === 'data',
    );
    expect(dataPart?.content?.value).toMatchObject({
      summary: '你好，已完成分析。',
      content: '你好，已完成分析。',
      model: 'deepseek-chat',
      finishReason: 'stop',
    });
  });

  it('defines non-empty capability systemPrompts for all preset business and specialist agents', () => {
    for (const profile of TEST_AGENT_PROFILES) {
      expect(profile.systemPrompt?.trim().length).toBeGreaterThan(20);
      expect(profile.model).toBe('deepseek-chat');
    }
    expect(PRESET_LLM_AGENT_CONFIGS.length).toBeGreaterThanOrEqual(6);
    for (const cfg of PRESET_LLM_AGENT_CONFIGS) {
      expect(cfg.systemPrompt.trim().length).toBeGreaterThan(20);
      expect(cfg.model).toBe('deepseek-chat');
    }
  });

  it('rejects private/loopback SSRF URLs and custom baseUrl without explicit apiKey', async () => {
    delete process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    await expect(validateSafeModelBaseUrl('http://127.0.0.1:8080/v1')).rejects.toThrow(
      ModelUrlSecurityError,
    );
    await expect(validateSafeModelBaseUrl('http://169.254.169.254/latest')).rejects.toThrow(
      ModelUrlSecurityError,
    );
    await expect(validateSafeModelBaseUrl('http://10.0.0.1/v1')).rejects.toThrow(
      ModelUrlSecurityError,
    );
    await expect(validateSafeModelBaseUrl('https://user:pass@api.deepseek.com')).rejects.toThrow(
      ModelUrlSecurityError,
    );
    expect(() => resolveProviderApiKey('https://evil.example.com/v1')).toThrow(
      ModelUrlSecurityError,
    );
    expect(resolveProviderApiKey('https://evil.example.com/v1', 'sk-custom')).toBe('sk-custom');
  });

  it('fails task when stream is truncated with finish_reason=length or incomplete JSON', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"{\\"summary\\":\\"未完"},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
          ),
        );
        controller.close();
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(sseBody, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );

    const executor = new DeepSeekLlmAgentExecutor({
      agentId: 'ds-unit-agent',
      name: 'DeepSeek 测试',
      description: '单元测试',
      baseUrl: 'https://api.deepseek.com',
      apiKey: 'sk-mock-unit-only',
      model: 'deepseek-chat',
      systemPrompt: '你是助手',
    });

    const { events, bus } = createMockEventBus();
    await executor.execute(
      {
        taskId: 'task_trunc',
        contextId: 'ctx_trunc',
        userMessage: {
          messageId: 'm_trunc',
          contextId: 'ctx_trunc',
          taskId: 'task_trunc',
          role: Role.ROLE_USER,
          parts: [
            {
              content: { $case: 'text', value: '请返回 JSON' },
              filename: '',
              mediaType: 'text/plain',
              metadata: undefined,
            },
          ],
          metadata: undefined,
          extensions: [],
          referenceTaskIds: [],
        },
      } as unknown as RequestContext,
      bus,
    );

    const statusEvents = events as Array<{
      kind?: string;
      data?: { status?: { state: TaskState } };
    }>;
    expect(
      statusEvents.some(
        (e) => e.kind === 'statusUpdate' && e.data?.status?.state === TaskState.TASK_STATE_COMPLETED,
      ),
    ).toBe(false);
    expect(
      statusEvents.some(
        (e) => e.kind === 'statusUpdate' && e.data?.status?.state === TaskState.TASK_STATE_FAILED,
      ),
    ).toBe(true);
  });
});
