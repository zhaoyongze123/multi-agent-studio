import { Usage, type Model, type ModelRequest, type ModelResponse } from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import type { MainAgentStreamEvent, MainAgentTurnRequest } from '@studio/agent-protocol';
import { describe, expect, it } from 'vitest';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeMainAgentAdapter } from './native-main-agent.adapter.js';

function createToolCallingMainModel(): Model {
  let turn = 0;
  return {
    async getResponse(_req: ModelRequest): Promise<ModelResponse> {
      throw new Error('stream expected');
    },
    async *getStreamedResponse(_req: ModelRequest): AsyncIterable<StreamEvent> {
      turn += 1;
      if (turn === 1) {
        yield {
          type: 'response_done',
          response: {
            id: 'resp_turn_1',
            usage: new Usage({ inputTokens: 80, outputTokens: 15, totalTokens: 95 }),
            output: [
              {
                type: 'function_call',
                id: 'fc_1',
                callId: 'call_wf_1',
                name: 'start_workflow_audit',
                arguments: JSON.stringify({ batchId: 'BATCH-99' }),
                status: 'completed',
              },
            ],
          },
        };
        return;
      }

      const finalText = '已为您启动审计工作流（runId: run_99）。<!--FOLLOWUPS:["查看进度"]-->';
      yield { type: 'output_text_delta', delta: finalText };
      yield {
        type: 'response_done',
        response: {
          id: 'resp_turn_2',
          usage: new Usage({ inputTokens: 120, outputTokens: 20, totalTokens: 140 }),
          output: [
            {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text: finalText }],
            },
          ],
        },
      };
    },
  };
}

describe('NativeMainAgentAdapter', () => {
  it('runs SDK Runner tool loop, invokes platform executor, and extracts followups', async () => {
    const adapter = new NativeMainAgentAdapter(new NativeModelAdapter(), new NativeAgentFactory());
    const events: MainAgentStreamEvent[] = [];

    const request: MainAgentTurnRequest = {
      idempotencyKey: 'turn_1',
      conversationId: 'conv_1',
      agentRef: 'main-agent',
      sessionCode: 'sess_main_1',
      systemInstruction: '你是业务助手',
      history: [{ role: 'user', content: '帮我审计 BATCH-99' }],
      runDigests: [],
      tools: [
        {
          name: 'start_workflow_audit',
          description: '启动审计工作流',
          kind: 'workflow_start',
          workflowId: 'wf_audit',
          workflowName: '审计流程',
          parametersSchema: {
            type: 'object',
            properties: { batchId: { type: 'string' } },
            required: ['batchId'],
          },
        },
      ],
      trigger: 'user_message',
    };

    const result = await adapter.runTurn(
      request,
      {
        async execute(_callId, toolName, args) {
          expect(toolName).toBe('start_workflow_audit');
          expect(args).toEqual({ batchId: 'BATCH-99' });
          return {
            runId: 'run_99',
            result: { status: 'accepted', runId: 'run_99' },
          };
        },
      },
      (ev) => {
        events.push(ev);
      },
      undefined,
      {
        modelOverride: createToolCallingMainModel(),
        modelNameOverride: 'mock-deepseek',
      },
    );

    expect(result.triggeredRunIds).toEqual(['run_99']);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.finalText).toBe('已为您启动审计工作流（runId: run_99）。');
    expect(result.followups).toEqual(['查看进度']);
    expect(result.usage?.totalTokens).toBe(235);
    expect(events.some((e) => e.type === 'tool_call_requested')).toBe(true);
    expect(events.some((e) => e.type === 'tool_call_resolved')).toBe(true);
    expect(events.some((e) => e.type === 'text_delta')).toBe(true);
  });
});
