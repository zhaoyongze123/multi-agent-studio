import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { ConversationDto, MessageDto } from '@studio/contracts';
import {
  buildOptimisticMessages,
  insertOptimisticMessages,
  reconcileIncomingMessage,
  removeOptimisticMessages,
  upsertSentMessagesCache,
  type ConversationDetailCache,
} from './command-adapter';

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

describe('command-adapter optimistic messages', () => {
  const conv: ConversationDto = {
    id: 'conv_1',
    applicationId: 'app_1',
    title: 'Test',
    pinned: false,
    createdBy: 'u_1',
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };

  function seedCache(queryClient: QueryClient): void {
    queryClient.setQueryData<ConversationDetailCache>(['conversation', 'conv_1'], {
      conversation: conv,
      messages: [],
      attachments: [],
    });
  }

  it('inserts optimistic user + assistant placeholder before backend responds', () => {
    const queryClient = new QueryClient();
    seedCache(queryClient);
    const { userMessage, assistantMessage } = buildOptimisticMessages({
      targetConvId: 'conv_1',
      content: '看看这张图',
      attachments: [{ id: 'att_1', name: 'menu.jpg', mimeType: 'image/jpeg', sizeBytes: 1234 }],
      clientRequestId: 'req_1',
    });

    insertOptimisticMessages({ queryClient, targetConvId: 'conv_1', userMessage, assistantMessage });

    const detail = queryClient.getQueryData<ConversationDetailCache>(['conversation', 'conv_1']);
    expect(detail?.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(detail?.messages[0]?.content).toBe('看看这张图');
    expect(detail?.messages[0]?.attachments[0]?.name).toBe('menu.jpg');
    expect(detail?.messages[1]?.metadata?.status).toBe('streaming');
  });

  it('replaces optimistic message in place when real SSE message arrives with same clientRequestId', () => {
    const { userMessage, assistantMessage } = buildOptimisticMessages({
      targetConvId: 'conv_1',
      content: 'hello',
      clientRequestId: 'req_2',
    });
    const realUser = {
      ...makeMsg('msg_real_u', 'user', '2026-12-22T00:00:01.000Z'),
      metadata: { clientRequestId: 'req_2' },
    };
    const realAssistant = {
      ...makeMsg('msg_real_a', 'assistant', '2026-12-22T00:00:02.000Z'),
      metadata: { clientRequestId: 'req_2', status: 'streaming' as const },
    };

    let messages = [userMessage, assistantMessage];
    messages = reconcileIncomingMessage(messages, realUser);
    messages = reconcileIncomingMessage(messages, realAssistant);

    expect(messages.map((m) => m.id)).toEqual(['msg_real_u', 'msg_real_a']);
  });

  it('removes optimistic messages on failure rollback', () => {
    const queryClient = new QueryClient();
    seedCache(queryClient);
    const { userMessage, assistantMessage } = buildOptimisticMessages({
      targetConvId: 'conv_1',
      content: 'hello',
      clientRequestId: 'req_3',
    });
    insertOptimisticMessages({ queryClient, targetConvId: 'conv_1', userMessage, assistantMessage });

    removeOptimisticMessages({ queryClient, targetConvId: 'conv_1', clientRequestId: 'req_3' });

    const detail = queryClient.getQueryData<ConversationDetailCache>(['conversation', 'conv_1']);
    expect(detail?.messages).toEqual([]);
  });
});
