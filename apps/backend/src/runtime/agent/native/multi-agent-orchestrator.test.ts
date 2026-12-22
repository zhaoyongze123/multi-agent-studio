import { Usage, type Model, type ModelRequest, type ModelResponse } from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import { describe, expect, it } from 'vitest';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeMultiAgentOrchestrator } from './multi-agent-orchestrator.js';

function createSequenceModel(responses: ModelResponse[]): Model {
  let idx = 0;
  return {
    async getResponse(_req: ModelRequest): Promise<ModelResponse> {
      const next = responses[Math.min(idx, responses.length - 1)]!;
      idx += 1;
      return next;
    },
    async *getStreamedResponse(_req: ModelRequest): AsyncIterable<StreamEvent> {
      yield* [];
      throw new Error('non-stream expected');
    },
  };
}

describe('NativeMultiAgentOrchestrator', () => {
  it('coordinates sub-agents via SDK asTool() without custom orchestration loop', async () => {
    const factory = new NativeAgentFactory();
    const orchestrator = new NativeMultiAgentOrchestrator(new NativeModelAdapter(), factory);

    const subModel = createSequenceModel([
      {
        usage: new Usage({ inputTokens: 10, outputTokens: 5, totalTokens: 15 }),
        output: [
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text: '{"total":5000}' }],
          },
        ],
      },
    ]);

    const coordModel = createSequenceModel([
      {
        usage: new Usage({ inputTokens: 20, outputTokens: 10, totalTokens: 30 }),
        output: [
          {
            type: 'function_call',
            id: 'fc_sub_1',
            callId: 'call_sub_1',
            name: 'analyze_data',
            arguments: JSON.stringify({ input: 'sales.xlsx' }),
            status: 'completed',
          },
        ],
      },
      {
        usage: new Usage({ inputTokens: 30, outputTokens: 12, totalTokens: 42 }),
        output: [
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text: '分析完成，总计 5000。' }],
          },
        ],
      },
    ]);

    const subAgent = factory.createAgent({
      name: 'sub-analyzer',
      instructions: 'Analyze data',
      model: subModel,
    });

    const res = await orchestrator.runAutonomous({
      coordinatorName: 'coordinator',
      coordinatorInstructions: 'Delegate to analyze_data',
      prompt: 'Run analysis',
      subAgents: [
        {
          agent: subAgent,
          toolName: 'analyze_data',
          toolDescription: 'Analyze input data',
        },
      ],
      modelOverride: coordModel,
    });

    expect(res.invokedTools).toEqual(['analyze_data']);
    expect(res.finalText).toBe('分析完成，总计 5000。');
  });
});
