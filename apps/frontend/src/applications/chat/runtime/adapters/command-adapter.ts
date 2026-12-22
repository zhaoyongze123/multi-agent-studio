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

export interface OptimisticAttachmentInput {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface SubmitConversationMessageInput {
  content: string;
  attachmentIds?: string[];
  attachments?: OptimisticAttachmentInput[];
  references?: ContextReference[];
  intent?: MessageIntent;
  confirmed?: boolean;
  modelOptions?: ModelRuntimeOptionsDto;
}

export interface OptimisticMessagesInput {
  targetConvId: string;
  content: string;
  attachments?: OptimisticAttachmentInput[];
  references?: ContextReference[];
  intent?: MessageIntent;
  clientRequestId: string;
}

/**
 * 按 assistant-ui ExternalStoreRuntime 契约构建乐观消息：
 * onNew 必须在等待后端响应前把用户消息与助手占位写入外部 store，避免发送后空白。
 * metadata.clientRequestId 用于与后端真实消息对账替换。
 */
export function buildOptimisticMessages(input: OptimisticMessagesInput): {
  userMessage: MessageDto;
  assistantMessage: MessageDto;
} {
  const now = new Date().toISOString();
  const userId = `optimistic_user_${input.clientRequestId}`;
  const assistantId = `optimistic_assistant_${input.clientRequestId}`;
  const intent = input.intent ?? 'ask';
  const userMessage: MessageDto = {
    id: userId,
    conversationId: input.targetConvId,
    role: 'user',
    content: input.content,
    runId: null,
    metadata: { optimistic: true, clientRequestId: input.clientRequestId, intent },
    attachments: (input.attachments ?? []).map((att) => ({
      id: att.id,
      conversationId: input.targetConvId,
      messageId: userId,
      name: att.name,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes ?? 0,
      previewText: '',
      createdAt: now,
    })),
    references: input.references ?? [],
    intent,
    suggestedFollowups: [],
    createdAt: now,
  };
  const assistantMessage: MessageDto = {
    id: assistantId,
    conversationId: input.targetConvId,
    role: 'assistant',
    content: '',
    runId: null,
    metadata: {
      optimistic: true,
      clientRequestId: input.clientRequestId,
      status: 'streaming',
      replyToMessageId: userId,
      parts: [{ kind: 'text', id: `part_reply_${assistantId}`, text: '' }],
    },
    attachments: [],
    suggestedFollowups: [],
    createdAt: now,
  };
  return { userMessage, assistantMessage };
}

export function insertOptimisticMessages(params: {
  queryClient: QueryClient;
  targetConvId: string;
  userMessage: MessageDto;
  assistantMessage: MessageDto;
}): void {
  const { queryClient, targetConvId, userMessage, assistantMessage } = params;
  queryClient.setQueryData<ConversationDetailCache>(
    ['conversation', targetConvId],
    (old) => {
      if (!old) return old;
      const rest = old.messages.filter(
        (m) => m.id !== userMessage.id && m.id !== assistantMessage.id,
      );
      return { ...old, messages: [...rest, userMessage, assistantMessage] };
    },
  );
}

/** 失败回滚或真实消息已入缓存后清理对应请求的乐观消息 */
export function removeOptimisticMessages(params: {
  queryClient: QueryClient;
  targetConvId: string;
  clientRequestId: string;
}): void {
  const { queryClient, targetConvId, clientRequestId } = params;
  queryClient.setQueryData<ConversationDetailCache>(
    ['conversation', targetConvId],
    (old) => {
      if (!old) return old;
      const next = old.messages.filter(
        (m) => !(m.metadata?.optimistic === true && m.metadata?.clientRequestId === clientRequestId),
      );
      if (next.length === old.messages.length) return old;
      return { ...old, messages: next };
    },
  );
}

/**
 * 将 SSE 到达的真实消息合并进消息列表：
 * 若存在同 clientRequestId、同角色的乐观消息，原地替换以保持顺序并避免重复。
 */
export function reconcileIncomingMessage(
  prev: MessageDto[],
  incoming: MessageDto,
): MessageDto[] {
  if (prev.some((m) => m.id === incoming.id)) {
    return prev.map((m) => (m.id === incoming.id ? incoming : m));
  }
  const clientRequestId =
    typeof incoming.metadata?.clientRequestId === 'string'
      ? incoming.metadata.clientRequestId
      : undefined;
  if (clientRequestId) {
    const idx = prev.findIndex(
      (m) =>
        m.metadata?.optimistic === true &&
        m.metadata?.clientRequestId === clientRequestId &&
        m.role === incoming.role,
    );
    if (idx >= 0) {
      return prev.map((m, i) => (i === idx ? incoming : m));
    }
  }
  return [...prev, incoming];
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
