import { Usage, type ModelResponse } from '@openai/agents-core';
import { describe, expect, it } from 'vitest';
import {
  AgentInvocationCancelledError,
  AgentInvocationTimeoutError,
} from '../../../adapters/a2a-agent.adapter.js';
import {
  classifyRuntimeError,
  extractUsageMetrics,
  pumpMainAgentStreamEvents,
} from './event-adapter.js';

describe('NativeEventAdapter', () => {
  it('sanitizes leaked protocol tokens in streamed main agent deltas', async () => {
    const emitted: string[] = [];
    async function* fakeStream() {
      yield {
        type: 'raw_model_stream_event' as const,
        data: {
          type: 'output_text_delta' as const,
          delta: '你好，<||DSML||calls><||DSML||invoke name="foo">',
        },
        source: 'test',
      };
      yield {
        type: 'raw_model_stream_event' as const,
        data: {
          type: 'output_text_delta' as const,
          delta: '</||DSML||invoke></||DSML||calls>已完成。',
        },
        source: 'test',
      };
    }

    const res = await pumpMainAgentStreamEvents(fakeStream(), (ev) => {
      if (ev.type === 'text_delta') emitted.push(ev.text);
    });

    expect(emitted.join('')).toBe('你好，已完成。');
    expect(res.visibleText).toBe('你好，已完成。');
    expect(res.protocolDiagnostics?.leakedProtocolCount).toBeGreaterThan(0);
  });

  it('aggregates usage metrics across SDK rawResponses', () => {
    const responses: ModelResponse[] = [
      {
        usage: new Usage({ inputTokens: 100, outputTokens: 25, totalTokens: 125 }),
        output: [],
      },
      {
        usage: new Usage({ inputTokens: 150, outputTokens: 35, totalTokens: 185 }),
        output: [],
      },
    ];

    const metrics = extractUsageMetrics(responses, 'deepseek-flash');
    expect(metrics).toEqual({
      inputTokens: 250,
      outputTokens: 60,
      totalTokens: 310,
      modelName: 'deepseek-flash',
    });
  });

  it('classifies aborted TimeoutError and Cancel errors accurately', () => {
    const timeoutController = new AbortController();
    const timeoutErr = new Error('timeout');
    timeoutErr.name = 'TimeoutError';
    timeoutController.abort(timeoutErr);

    expect(
      classifyRuntimeError(new Error('raw'), timeoutController.signal, 5000, 'agent-a'),
    ).toBeInstanceOf(AgentInvocationTimeoutError);

    const cancelController = new AbortController();
    cancelController.abort(new Error('user cancelled'));
    expect(
      classifyRuntimeError(new Error('raw'), cancelController.signal, 5000, 'agent-a'),
    ).toBeInstanceOf(AgentInvocationCancelledError);
  });
});
