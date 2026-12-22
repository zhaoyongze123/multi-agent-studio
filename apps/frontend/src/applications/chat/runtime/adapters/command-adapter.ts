import type { QueryClient } from '@tanstack/react-query';
import type {
  AttachmentRefDto,
  ContextReference,
  ConversationDto,
  MessageDto,
  MessageIntent,
  ModelRuntimeOptionsDto,
} from '@studio/contracts';
import { studioApi } from '../../../../lib/api';

export interface ConversationDetailCache {
  conversation: ConversationDto;
  messages: MessageDto[];
  attachments: AttachmentRefDto[];
}

export interface SubmitConversationMessageInput {
  content: string;
  attachmentIds?: string[];
  references?: ContextReference[];
  intent?: MessageIntent;
  confirmed?: boolean;
  modelOptions?: ModelRuntimeOptionsDto;
}

/**
 * 将发送接口返回的 userMessage + assistantMessage 安全合并进 TanStack Query 缓存。
 * 若 SSE 先于 HTTP 响应插入了 assistantMessage，确保 userMessage 插入在其之前。
 */
export function upsertSentMessagesCache(params: {
  queryClient: QueryClient;
  appId: string;
  targetConvId: string;
  userMessage: MessageDto;
  assistantMessage: MessageDto;
  pendingCreatedConversation?: ConversationDto | null;
}): void {
  const {
    queryClient,
    appId,
    targetConvId,
    userMessage,
    assistantMessage,
    pendingCreatedConversation,
  } = params;

  queryClient.setQueryData<ConversationDetailCache>(
    ['conversation', targetConvId],
    (old) => {
      if (!old) return old;
      const nextMessages = [...old.messages];
      for (const msg of [userMessage, assistantMessage]) {
        const idx = nextMessages.findIndex((m) => m.id === msg.id);
        if (idx >= 0) {
          nextMessages[idx] = { ...msg, ...nextMessages[idx] };
        } else if (msg.id === userMessage.id) {
          const assistantIdx = nextMessages.findIndex((m) => m.id === assistantMessage.id);
          if (assistantIdx >= 0) {
            nextMessages.splice(assistantIdx, 0, msg);
          } else {
            nextMessages.push(msg);
          }
        } else {
          nextMessages.push(msg);
        }
      }
      return {
        ...old,
        conversation: {
          ...old.conversation,
          updatedAt: assistantMessage.createdAt,
        },
        messages: nextMessages,
      };
    },
  );

  queryClient.setQueryData<{ conversations: ConversationDto[] }>(
    ['conversations', appId],
    (old) => {
      const list = old?.conversations ?? [];
      const existing =
        list.find((c) => c.id === targetConvId) ?? pendingCreatedConversation ?? undefined;
      if (!existing || existing.id !== targetConvId) return old;
      const updated: ConversationDto = {
        ...existing,
        updatedAt: assistantMessage.createdAt,
      };
      const rest = list.filter((c) => c.id !== targetConvId);
      return { conversations: [updated, ...rest] };
    },
  );
}

/**
 * 取消当前聊天回合的流式生成（不直接等同于取消后台独立 Workflow Run）。
 */
export async function cancelConversationTurn(
  convId: string,
  queryClient: QueryClient,
): Promise<void> {
  await studioApi.cancelConversationTurn(convId);
  await queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
}
