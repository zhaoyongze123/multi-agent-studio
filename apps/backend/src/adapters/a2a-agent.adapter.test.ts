import { TaskState } from '@a2a-js/sdk';
import { describe, expect, it } from 'vitest';
import type { AgentInvocationRequest } from '@studio/agent-protocol';
import { A2AAgentAdapter } from './a2a-agent.adapter.js';

function adapterWithStream(chunks: unknown[]): A2AAgentAdapter {
  const adapter = new A2AAgentAdapter('http://127.0.0.1:1');
  (adapter as unknown as { factory: { createFromUrl: () => Promise<unknown> } }).factory = {
    createFromUrl: async () => ({
      sendMessageStream: () => (async function* () {
        for (const chunk of chunks) yield chunk;
      })(),
    }),
  };
  return adapter;
}

function statusChunk(state: TaskState, text: string) {
  return {
    payload: {
      $case: 'statusUpdate',
      value: {
        taskId: 'task_1',
        contextId: 'ctx_1',
        status: {
          state,
          message: {
            parts: [{ content: { $case: 'text', value: text } }],
          },
        },
      },
    },
  };
}

describe('A2AAgentAdapter failure status', () => {
  it('surfaces the terminal failure reason instead of streamed report content', async () => {
    const adapter = adapterWithStream([
      statusChunk(TaskState.TASK_STATE_WORKING, '# 很长的报告正文'),
      statusChunk(
        TaskState.TASK_STATE_FAILED,
        '[deepseek-chat-agent] 调用失败: 模型输出未正常完成 (finish_reason=length)',
      ),
    ]);
    const request = {
      idempotencyKey: 'key_1',
      runId: 'run_1',
      nodeId: 'nd_finalize',
      attempt: 1,
      agentId: 'deepseek-chat-agent',
      sessionCode: 'sess_1',
      instruction: '生成最终报告',
      inputs: {},
      artifacts: [],
      timeoutMs: 0,
    } as AgentInvocationRequest;

    let caught: unknown;
    try {
      await adapter.invoke(request);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    const message = (caught as Error).message;
    expect(message).toBe(
      'A2A agent deepseek-chat-agent failed: [deepseek-chat-agent] 调用失败: 模型输出未正常完成 (finish_reason=length)',
    );
    expect(message).not.toContain('很长的报告正文');
  });
});
