import { describe, expect, it } from 'vitest';
import type { MessageDto } from '@studio/contracts';
import { convertStudioMessageToThreadMessage } from './message-adapter';

describe('ordered message-adapter', () => {
  it('preserves exact backend part ordering across text, tool_call, workflow_call, structured_result, artifact, and citation', () => {
    const msg: MessageDto = {
      id: 'msg_1',
      conversationId: 'conv_1',
      role: 'assistant',
      content: '开场说明\n\n最终结论',
      intent: 'ask',
      runId: 'run_1',
      references: [],
      attachments: [],
      suggestedFollowups: [],
      metadata: {
        status: 'completed',
        parts: [
          { kind: 'text', id: 'p_intro', phase: 'intro', text: '开场说明' },
          {
            kind: 'tool_call',
            callId: 'tc_1',
            toolName: 'query_inventory',
            status: 'completed',
            args: { sku: 'SKU-01' },
            result: { count: 320 },
          },
          {
            kind: 'workflow_call',
            callId: 'wf_1',
            toolName: 'start_workflow',
            workflowId: 'wf_outbound',
            workflowName: '出库核验流程',
            runId: 'run_1',
            status: 'completed',
          },
          { kind: 'text', id: 'p_outro', phase: 'conclusion', text: '最终结论' },
          {
            kind: 'structured_result',
            id: 'res_1',
            runId: 'run_1',
            output: { diffRate: '0.5%' },
          },
          {
            kind: 'artifact',
            artifactId: 'art_1',
            runId: 'run_1',
            name: 'report.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            sizeBytes: 1024,
            version: 1,
          },
          {
            kind: 'citation',
            id: 'cit_1',
            refType: 'artifact',
            label: 'report.xlsx',
            artifactId: 'art_1',
            runId: 'run_1',
          },
        ],
      },
      createdAt: '2026-12-22T00:00:00.000Z',
    };

    const projected = convertStudioMessageToThreadMessage(msg);
    expect(projected.id).toBe('msg_1');
    expect(projected.role).toBe('assistant');
    expect(projected.status).toEqual({ type: 'complete', reason: 'stop' });

    const parts = projected.content as unknown as Array<Record<string, unknown>>;
    expect(parts.map((p) => (p.type === 'data' ? `data:${p.name}` : p.type))).toEqual([
      'text',
      'tool-call',
      'data:workflow_call',
      'text',
      'data:structured_result',
      'data:artifact',
      'data:citation',
    ]);
    expect(parts[0]).toEqual({ type: 'text', text: '开场说明' });
    expect(parts[1]).toMatchObject({
      type: 'tool-call',
      toolCallId: 'tc_1',
      toolName: 'query_inventory',
      result: { count: 320 },
    });
    expect(parts[3]).toEqual({ type: 'text', text: '最终结论' });
  });

  it('maps streaming, error, and cancelled statuses accurately', () => {
    const base: MessageDto = {
      id: 'msg_2',
      conversationId: 'conv_1',
      role: 'assistant',
      content: '进行中',
      intent: 'ask',
      runId: null,
      references: [],
      attachments: [],
      suggestedFollowups: [],
      metadata: { status: 'streaming' },
      createdAt: '2026-12-22T00:00:00.000Z',
    };

    expect(convertStudioMessageToThreadMessage(base).status).toEqual({ type: 'running' });
    expect(
      convertStudioMessageToThreadMessage({ ...base, metadata: { status: 'failed' } }).status,
    ).toEqual({ type: 'incomplete', reason: 'error' });
    expect(
      convertStudioMessageToThreadMessage({ ...base, metadata: { status: 'cancelled' } }).status,
    ).toEqual({ type: 'incomplete', reason: 'cancelled' });
  });

  it('maps user quote and attachments cleanly', () => {
    const userMsg: MessageDto = {
      id: 'msg_u1',
      conversationId: 'conv_1',
      role: 'user',
      content: '请解释这段',
      intent: 'ask',
      runId: null,
      references: [{ kind: 'message', sourceId: 'msg_1', excerpt: '关键依据' }],
      attachments: [
        {
          id: 'att_1',
          conversationId: 'conv_1',
          messageId: 'msg_u1',
          name: 'notes.md',
          mimeType: 'text/markdown',
          sizeBytes: 128,
          previewText: '# notes',
          createdAt: '2026-12-22T00:00:00.000Z',
        },
      ],
      suggestedFollowups: [],
      metadata: {},
      createdAt: '2026-12-22T00:00:00.000Z',
    };

    const projected = convertStudioMessageToThreadMessage(userMsg);
    expect(projected.metadata).toEqual({
      custom: { quote: { text: '关键依据', messageId: 'msg_1' } },
    });
    expect(projected.attachments).toHaveLength(1);
    expect(projected.attachments![0]).toMatchObject({
      id: 'att_1',
      name: 'notes.md',
      type: 'document',
    });
  });
});
