import { Usage, type Model, type ModelRequest, type ModelResponse } from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import type { MainAgentStreamEvent, MainAgentTurnRequest } from '@studio/agent-protocol';
import { describe, expect, it } from 'vitest';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeMainAgentAdapter } from './native-main-agent.adapter.js';
import type { NativeAgentRuntimeService } from './native-agent-runtime.service.js';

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

  it('passes multimodal input_image items on the last user message when imageDataUrl is provided', async () => {
    const capturedInputs: unknown[] = [];
    const visionModel: Model = {
      async getResponse(): Promise<ModelResponse> {
        throw new Error('stream expected');
      },
      async *getStreamedResponse(req: ModelRequest): AsyncIterable<StreamEvent> {
        capturedInputs.push(req.input);
        yield { type: 'output_text_delta', delta: '这是一张菜单图片。' };
        yield {
          type: 'response_done',
          response: {
            id: 'resp_vision_1',
            usage: new Usage({ inputTokens: 50, outputTokens: 10, totalTokens: 60 }),
            output: [
              {
                type: 'message',
                role: 'assistant',
                status: 'completed',
                content: [{ type: 'output_text', text: '这是一张菜单图片。' }],
              },
            ],
          },
        };
      },
    };

    const adapter = new NativeMainAgentAdapter(new NativeModelAdapter(), new NativeAgentFactory());
    const result = await adapter.runTurn(
      {
        idempotencyKey: 'turn_img_1',
        conversationId: 'conv_img_1',
        agentRef: 'main-agent',
        systemInstruction: '你是图像识别助手',
        history: [{ role: 'user', content: '请识别这张菜单图片' }],
        runDigests: [],
        tools: [],
        attachments: [
          {
            id: 'att_img_1',
            name: 'menu.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 128,
            previewText: '[二进制文件: menu.jpg]',
            imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          },
        ],
        trigger: 'user_message',
      },
      {
        async execute() {
          return { result: {} };
        },
      },
      undefined,
      undefined,
      { modelOverride: visionModel, modelNameOverride: 'mock-vision' },
    );

    expect(result.finalText).toBe('这是一张菜单图片。');
    expect(capturedInputs).toHaveLength(1);
    const inputList = capturedInputs[0] as Array<{
      role?: string;
      content?: Array<{ type?: string; image?: string; text?: string }>;
    }>;
    const lastUser = inputList.find((item) => item.role === 'user');
    expect(Array.isArray(lastUser?.content)).toBe(true);
    expect(lastUser?.content?.some((c) => c.type === 'input_text' && c.text === '请识别这张菜单图片')).toBe(true);
    expect(
      lastUser?.content?.some(
        (c) => c.type === 'input_image' && c.image === 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      ),
    ).toBe(true);
  });

  it('loads unified agent config, runs MCP-capable runtime, and returns workspace outputs', async () => {
    const captured: Array<Record<string, unknown>> = [];
    const agentConfig = {
      agentId: 'agent_chief_coordinator',
      name: '主 Agent · 任务协调',
      description: '协调',
      systemPrompt: '你是统一配置的主 Agent。',
      modelConfigId: 'model_deepseek_chat',
      skillIds: ['skill_task_coordination'],
      connectorIds: ['conn_office_tools'],
      allowedToolNames: ['create_chart'],
      skills: [],
      status: 'published',
      version: 1,
      assetKind: 'system' as const,
      hasToolAccess: true,
    };
    const runtime = {
      resolveAgent: async (agentId: string) =>
        agentId === 'agent_chief_coordinator' ? agentConfig : null,
      resolveWorkspace: (namespace: string, id: string) => `/tmp/${namespace}/${id}`,
      composeInstructions: (
        agent: typeof agentConfig,
        options: { workspaceDir?: string; extraInstructions?: string[] },
      ) => [agent.systemPrompt, ...(options.extraInstructions ?? [])].join('\n\n'),
      materializeWorkspaceInputs: async () => [],
      runAgent: async (params: Record<string, unknown>) => {
        captured.push(params);
        const onToolStart = params.onToolStart as
          | ((trace: Record<string, unknown>) => Promise<void>)
          | undefined;
        const onToolTrace = params.onToolTrace as
          | ((trace: Record<string, unknown>) => Promise<void>)
          | undefined;
        await onToolStart?.({
          callId: 'call_office_1',
          toolName: 'create_chart',
          connectorId: 'conn_office_tools',
          args: { type: 'bar' },
        });
        await onToolTrace?.({
          callId: 'call_office_1',
          toolName: 'create_chart',
          connectorId: 'conn_office_tools',
          args: { type: 'bar' },
          status: 'completed',
          result: 'chart.png',
        });
        return {
          runStream: { finalOutput: '已生成报告。', rawResponses: [] },
          pumped: { visibleText: '已生成报告。' },
        };
      },
      listWorkspaceOutputs: async () => [
        { name: 'report.md', mimeType: 'text/markdown', sizeBytes: 4, bytes: Buffer.from('# hi') },
        { name: 'chart.png', mimeType: 'image/png', sizeBytes: 2, bytes: Buffer.from([1, 2]) },
      ],
    } as unknown as NativeAgentRuntimeService;

    const adapter = new NativeMainAgentAdapter(
      new NativeModelAdapter(),
      new NativeAgentFactory(),
      runtime,
    );
    const streamEvents: Array<{ type: string; callId?: string }> = [];
    const result = await adapter.runTurn(
      {
        idempotencyKey: 'turn:conv_u:msg_1',
        conversationId: 'conv_u',
        agentRef: 'agent_chief_coordinator',
        systemInstruction: '你是应用主 Agent。',
        history: [{ role: 'user', content: '帮我生成报告' }],
        runDigests: [],
        tools: [],
        trigger: 'user_message',
        resolvedModel: {
          modelId: 'deepseek-chat',
          baseUrl: 'https://api.deepseek.com',
          apiKey: 'test-key',
        },
      },
      {
        async execute() {
          return { result: {} };
        },
      },
      async (event) => {
        streamEvents.push(event as { type: string; callId?: string });
      },
    );

    expect(result.finalText).toBe('已生成报告。');
    expect(
      streamEvents
        .filter((e) => e.type === 'tool_call_requested' || e.type === 'tool_call_resolved')
        .map((e) => `${e.type}:${e.callId ?? ''}`),
    ).toEqual([
      'tool_call_requested:call_office_1',
      'tool_call_resolved:call_office_1',
    ]);
    expect(captured).toHaveLength(1);
    const params = captured[0] as {
      agent: { hasToolAccess: boolean; connectorIds: string[] };
      instructions: string;
      tools: unknown[];
    };
    expect(params.agent.hasToolAccess).toBe(true);
    expect(params.agent.connectorIds).toEqual(['conn_office_tools']);
    expect(params.instructions).toContain('你是统一配置的主 Agent。');
    expect(params.instructions).toContain('你是应用主 Agent。');
    expect(result.outputs).toEqual([
      { name: 'report.md', mimeType: 'text/markdown', sizeBytes: 4, contentText: '# hi' },
      {
        name: 'chart.png',
        mimeType: 'image/png',
        sizeBytes: 2,
        contentBase64: Buffer.from([1, 2]).toString('base64'),
      },
    ]);
  });

  it('disables MCP tools for read-only intents while keeping unified agent instructions', async () => {
    const captured: Array<Record<string, unknown>> = [];
    const agentConfig = {
      agentId: 'agent_chief_coordinator',
      name: '主 Agent · 任务协调',
      description: '协调',
      systemPrompt: '你是统一配置的主 Agent。',
      modelConfigId: 'model_deepseek_chat',
      skillIds: [],
      connectorIds: ['conn_office_tools'],
      allowedToolNames: ['create_chart'],
      skills: [],
      status: 'published',
      version: 1,
      assetKind: 'system' as const,
      hasToolAccess: true,
    };
    const runtime = {
      resolveAgent: async () => agentConfig,
      resolveWorkspace: (namespace: string, id: string) => `/tmp/${namespace}/${id}`,
      composeInstructions: (
        agent: typeof agentConfig,
        options: { workspaceDir?: string; extraInstructions?: string[] },
      ) => [agent.systemPrompt, ...(options.extraInstructions ?? [])].join('\n\n'),
      materializeWorkspaceInputs: async () => [],
      runAgent: async (params: Record<string, unknown>) => {
        captured.push(params);
        return {
          runStream: { finalOutput: '这是只读总结。', rawResponses: [] },
          pumped: { visibleText: '这是只读总结。' },
        };
      },
      listWorkspaceOutputs: async () => [],
    } as unknown as NativeAgentRuntimeService;

    const adapter = new NativeMainAgentAdapter(
      new NativeModelAdapter(),
      new NativeAgentFactory(),
      runtime,
    );
    const result = await adapter.runTurn(
      {
        idempotencyKey: 'turn:conv_ro:msg_1',
        conversationId: 'conv_ro',
        agentRef: 'agent_chief_coordinator',
        systemInstruction: '你是应用主 Agent。',
        history: [{ role: 'user', content: '帮我总结' }],
        runDigests: [],
        tools: [],
        intent: 'summarize',
        trigger: 'user_message',
        resolvedModel: {
          modelId: 'deepseek-chat',
          baseUrl: 'https://api.deepseek.com',
          apiKey: 'test-key',
        },
      },
      {
        async execute() {
          return { result: {} };
        },
      },
    );

    expect(result.finalText).toBe('这是只读总结。');
    const params = captured[0] as {
      agent: { hasToolAccess: boolean; connectorIds: string[]; allowedToolNames: string[] };
      instructions: string;
    };
    expect(params.agent.hasToolAccess).toBe(false);
    expect(params.agent.connectorIds).toEqual([]);
    expect(params.agent.allowedToolNames).toEqual([]);
    expect(params.instructions).toContain('你是统一配置的主 Agent。');
  });
});
