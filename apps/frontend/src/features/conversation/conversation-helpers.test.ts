import type { MessageDto } from '@studio/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildQuoteReference,
  clampPanelPercent,
  readAppendQuote,
  readPersistedMessageQuote,
} from './conversation-helpers';

function makeUserMessage(references?: MessageDto['references']): MessageDto {
  return {
    id: 'msg_user_1',
    conversationId: 'conv_1',
    role: 'user',
    content: '追问',
    runId: null,
    metadata: {},
    attachments: [],
    ...(references ? { references } : {}),
    createdAt: '2026-06-15T12:00:00.000Z',
  };
}

describe('conversation quote helpers', () => {
  it('extracts quote from AppendMessage metadata and ignores malformed payloads', () => {
    expect(
      readAppendQuote({
        metadata: { custom: { quote: { text: ' 引用片段 ', messageId: 'msg_1' } } },
      }),
    ).toEqual({ text: '引用片段', messageId: 'msg_1' });
    expect(readAppendQuote({ metadata: { custom: { quote: { text: '', messageId: 'msg_1' } } } })).toBeNull();
    expect(readAppendQuote({ metadata: { custom: { quote: { text: '片段' } } } })).toBeNull();
    expect(readAppendQuote({})).toBeNull();
  });

  it('builds message-kind context reference capped by excerpt budget', () => {
    const longText = 'a'.repeat(4500);
    const ref = buildQuoteReference({ text: longText, messageId: 'msg_1' });
    expect(ref.kind).toBe('message');
    expect(ref.sourceId).toBe('msg_1');
    expect(ref.excerpt).toHaveLength(4000);
  });

  it('reads persisted message reference back into quote info', () => {
    expect(
      readPersistedMessageQuote(
        makeUserMessage([
          { id: 'ref_1', kind: 'message', sourceId: 'msg_assistant_1', excerpt: '被引用的回答片段' },
        ]),
      ),
    ).toEqual({ text: '被引用的回答片段', messageId: 'msg_assistant_1' });
    expect(readPersistedMessageQuote(makeUserMessage([]))).toBeNull();
    expect(
      readPersistedMessageQuote(
        makeUserMessage([{ id: 'ref_2', kind: 'artifact', sourceId: 'art_1', excerpt: '产物' }]),
      ),
    ).toBeNull();
  });
});

describe('workspace panel percent helper', () => {
  it('clamps workspace width into readable range and falls back on invalid input', () => {
    expect(clampPanelPercent(42)).toBe(42);
    expect(clampPanelPercent(10)).toBe(28);
    expect(clampPanelPercent(90)).toBe(68);
    expect(clampPanelPercent(Number.NaN)).toBe(42);
  });
});
