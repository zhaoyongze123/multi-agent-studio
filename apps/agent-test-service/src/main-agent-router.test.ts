import { describe, expect, it } from 'vitest';
import type { MainAgentTurnRequest } from '@studio/agent-protocol';
import { buildSystemPrompt, toOpenAiTools } from './main-agent-router.js';

const baseRequest: MainAgentTurnRequest = {
  idempotencyKey: 'turn:conv:msg',
  conversationId: 'conv_1',
  agentRef: 'main',
  systemInstruction: 'sys',
  history: [{ role: 'user', content: '请解释这段内容' }],
  runDigests: [],
  tools: [
    {
      name: 'start_workflow_demo',
      kind: 'workflow_start',
      description: '启动流程',
      parametersSchema: { type: 'object', properties: {} },
      workflowId: 'wf_1',
      workflowName: '示例流程',
    },
    {
      name: 'get_workflow_status',
      kind: 'workflow_read',
      description: '查询流程状态',
      parametersSchema: { type: 'object', properties: {} },
    },
    {
      name: 'read_attachment',
      kind: 'attachment_read',
      description: '读取附件',
      parametersSchema: { type: 'object', properties: {} },
    },
  ],
  trigger: 'user_message',
};

describe('main agent router reference adaptation', () => {
  it('injects verified references and read-only intent into the sandbox system prompt', () => {
    const prompt = buildSystemPrompt({
      ...baseRequest,
      references: [
        {
          id: 'ref_1',
          kind: 'message',
          sourceId: 'msg_1',
          label: '历史回答片段',
          excerpt: '需要被解释的原文片段',
        },
      ],
      intent: 'explain',
    });

    expect(prompt).toContain('用户本条消息引用的内容');
    expect(prompt).toContain('需要被解释的原文片段');
    expect(prompt).toContain('只读分析');
    expect(prompt).toContain('kind=message');
  });

  it('exposes only read-only tools to the model for read-only intents', () => {
    const toolName = (tool: ReturnType<typeof toOpenAiTools>[number]) =>
      'function' in tool ? tool.function.name : '';
    const readonlyNames = toOpenAiTools({ ...baseRequest, intent: 'explain' }).map(toolName);
    expect(readonlyNames).toEqual(['get_workflow_status', 'read_attachment']);

    const fullNames = toOpenAiTools({ ...baseRequest, intent: 'ask' }).map(toolName);
    expect(fullNames).toContain('start_workflow_demo');
  });
});
