import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { ConversationDto, MessageDto } from '@studio/contracts';
import { upsertSentMessagesCache, type ConversationDetailCache } from './command-adapter';

function makeMsg(id: string, role: 'user' | 'assistant', createdAt: string): MessageDto {
  return {
    id,
    conversationId: 'conv_1',
    role,
    content: role === 'user' ? 'hello' : 'hi',
    intent: 'ask',
    runId: null,
    references: [],
    attachments: [],
    suggestedFollowups: [],
    metadata: {},
    createdAt,
  };
}

describe('command-adapter upsertSentMessagesCache', () => {
  it('inserts userMessage before assistantMessage when SSE already wrote assistantMessage first', () => {
    const queryClient = new QueryClient();
    const conv: ConversationDto = {
      id: 'conv_1',
      applicationId: 'app_1',
      title: 'Test',
      pinned: false,
      createdBy: 'u_1',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };
    const userMessage = makeMsg('msg_u1', 'user', '2026-12-22T00:00:01.000Z');
    const assistantMessage = makeMsg('msg_a1', 'assistant', '2026-12-22T00:00:02.000Z');

    // Simulate SSE arriving before POST response
    queryClient.setQueryData<ConversationDetailCache>(['conversation', 'conv_1'], {
      conversation: conv,
      messages: [assistantMessage],
      attachments: [],
    });
    queryClient.setQueryData<{ conversations: ConversationDto[] }>(['conversations', 'app_1'], {
      conversations: [conv],
    });

    upsertSentMessagesCache({
      queryClient,
      appId: 'app_1',
      targetConvId: 'conv_1',
      userMessage,
      assistantMessage,
    });

    const updated = queryClient.getQueryData<ConversationDetailCache>(['conversation', 'conv_1']);
    expect(updated?.messages.map((m) => m.id)).toEqual(['msg_u1', 'msg_a1']);
  });
});
