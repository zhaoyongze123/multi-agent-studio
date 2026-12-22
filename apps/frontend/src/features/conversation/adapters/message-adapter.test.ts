import { describe, expect, it } from 'vitest';
import type { MessageDto } from '@studio/contracts';
import { convertStudioMessageToThreadMessage } from './message-adapter';

describe('convertStudioMessageToThreadMessage', () => {
  it('maps user messages with quote metadata and persisted attachments', () => {
    const userMsg: MessageDto = {
      id: 'msg_u1',
      conversationId: 'conv_1',
      role: 'user',
      content: '请分析附件',
      runId: null,
      metadata: {},
      attachments: [
        {
          id: 'att_1',
          conversationId: 'conv_1',
          messageId: 'msg_u1',
          name: 'menu.png',
          mimeType: 'image/png',
          sizeBytes: 1024,
          previewText: '',
          createdAt: '2026-12-22T05:00:00.000Z',
        },
      ],
      references: [
        {
          id: 'ref_1',
          kind: 'message',
          sourceId: 'msg_prev',
          excerpt: '上一条回复摘录',
        },
      ],
      intent: 'ask',
      suggestedFollowups: [],
      createdAt: '2026-12-22T05:00:00.000Z',
    };

    const mapped = convertStudioMessageToThreadMessage(userMsg);
    expect(mapped.role).toBe('user');
    expect(mapped.attachments).toHaveLength(1);
    expect(mapped.attachments?.[0]?.type).toBe('image');
    expect((mapped.metadata?.custom as { quote?: { text: string } })?.quote?.text).toBe(
      '上一条回复摘录',
    );
  });

  it('maps assistant structured tool_call parts alongside copyable text', () => {
    const assistantMsg: MessageDto = {
      id: 'msg_a1',
      conversationId: 'conv_1',
      role: 'assistant',
      content: '已读取附件并完成分析。',
      runId: 'run_123',
      metadata: {
        parts: [
          { kind: 'text', id: 'p1', text: '已读取附件。' },
          {
            kind: 'tool_call',
            callId: 'call_1',
            toolName: 'read_attachment',
            status: 'completed',
            args: { attachmentId: 'att_1' },
            result: { filename: 'menu.png' },
          },
        ],
      },
      attachments: [],
      references: [],
      intent: 'ask',
      suggestedFollowups: [],
      createdAt: '2026-12-22T05:01:00.000Z',
    };

    const mapped = convertStudioMessageToThreadMessage(assistantMsg, {
      resolveRunCopyText: (_runId, textFromParts) => `${textFromParts}\n\n完整结论`,
    });

    expect(mapped.role).toBe('assistant');
    expect(Array.isArray(mapped.content)).toBe(true);
    const parts = mapped.content as Array<{ type: string; toolName?: string; text?: string }>;
    expect(parts[0]).toEqual({ type: 'text', text: '已读取附件。\n\n完整结论' });
    expect(parts[1]?.type).toBe('tool-call');
    expect(parts[1]?.toolName).toBe('read_attachment');
  });
});
