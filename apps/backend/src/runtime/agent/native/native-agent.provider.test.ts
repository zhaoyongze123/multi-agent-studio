import { Usage, type Model, type ModelRequest, type ModelResponse } from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import type { AgentStreamEvent } from '@studio/agent-protocol';
import { describe, expect, it } from 'vitest';
import { AgentInvocationCancelledError } from '../../../adapters/a2a-agent.adapter.js';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeAgentProvider } from './native-agent.provider.js';

function createDeterministicJsonModel(jsonText: string): Model {
  return {
    async getResponse(_req: ModelRequest): Promise<ModelResponse> {
      return {
        usage: new Usage({ inputTokens: 40, outputTokens: 12, totalTokens: 52 }),
        output: [
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text: jsonText }],
          },
        ],
      };
    },
    async *getStreamedResponse(_req: ModelRequest): AsyncIterable<StreamEvent> {
      yield { type: 'output_text_delta', delta: jsonText };
      yield {
        type: 'response_done',
        response: {
          id: 'resp_1',
          usage: new Usage({ inputTokens: 40, outputTokens: 12, totalTokens: 52 }),
          output: [
            {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text: jsonText }],
            },
          ],
        },
      };
    },
  };
}

describe('NativeAgentProvider', () => {
  it('executes invocation through SDK Runner, validates outputSchema, and emits lifecycle events', async () => {
    const provider = new NativeAgentProvider(new NativeModelAdapter(), new NativeAgentFactory());
    const events: AgentStreamEvent[] = [];

    const result = await provider.invoke(
      {
        idempotencyKey: 'idem_1',
        runId: 'run_native_1',
        nodeId: 'node_1',
        attempt: 1,
        agentId: 'analyst-agent',
        sessionCode: 'sess_1',
        instruction: 'Analyze batch',
        inputs: { batchId: 'B-001' },
        artifacts: [],
        outputSchema: [
          { key: 'passed', type: 'boolean', required: true },
          { key: 'score', type: 'number', required: true },
        ],
        timeoutMs: 10_000,
      },
      (ev) => {
        events.push(ev);
      },
      {
        modelOverride: createDeterministicJsonModel('{"passed":true,"score":98}'),
        modelNameOverride: 'mock-deepseek',
      },
    );

    expect(result.output).toEqual({ passed: true, score: 98 });
    expect(result.usage).toEqual({
      inputTokens: 40,
      outputTokens: 12,
      totalTokens: 52,
      modelName: 'mock-deepseek',
    });
    expect(events.map((e) => e.type)).toEqual([
      'accepted',
      'status',
      'delta',
      'status',
    ]);
  });

  it('cancels active run via cancelRunTasks', async () => {
    const provider = new NativeAgentProvider(new NativeModelAdapter(), new NativeAgentFactory());
    const hangingModel: Model = {
      async getResponse(): Promise<ModelResponse> {
        throw new Error('not used');
      },
      async *getStreamedResponse(req: ModelRequest): AsyncIterable<StreamEvent> {
        await new Promise<void>((_resolve, reject) => {
          req.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        });
        yield {
          type: 'response_done',
          response: { id: 'resp_cancel', usage: new Usage(), output: [] },
        };
      },
    };

    const promise = provider.invoke(
      {
        idempotencyKey: 'idem_cancel',
        runId: 'run_cancel_1',
        nodeId: 'node_1',
        attempt: 1,
        agentId: 'analyst-agent',
        sessionCode: 'sess_cancel',
        instruction: 'Long task',
        inputs: {},
        artifacts: [],
        timeoutMs: 30_000,
      },
      undefined,
      { modelOverride: hangingModel },
    );

    await new Promise((r) => setTimeout(r, 20));
    await provider.cancelRunTasks('run_cancel_1');

    await expect(promise).rejects.toBeInstanceOf(AgentInvocationCancelledError);
  });
});
