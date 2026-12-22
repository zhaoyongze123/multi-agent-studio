import type { ExternalStoreThreadListAdapter } from '@assistant-ui/react';
import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { AttachmentRefDto, ConversationDto, MessageDto } from '@studio/contracts';
import { clearDraftConversationId } from '@/features/conversation/draft-conversation';
import { studioApi } from '@/lib/api';

export function createStudioThreadListAdapter(params: {
  appId: string;
  activeConvId?: string;
  conversations: ConversationDto[];
  isLoading: boolean;
  queryClient: QueryClient;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  onAfterNavigate?: () => void;
  /** 预热创建/复用唯一空会话后进入新对话，由 Runtime 层提供 */
  onNewThread?: () => void;
}): ExternalStoreThreadListAdapter {
  const {
    appId,
    activeConvId,
    conversations,
    isLoading,
    queryClient,
    navigate,
    onAfterNavigate,
    onNewThread,
  } = params;

  return {
    threadId: activeConvId,
    isLoading,
    threads: conversations.map((c) => ({
      status: 'regular' as const,
      id: c.id,
      title: c.title,
      createdAt: new Date(c.updatedAt),
    })),
    onSwitchToNewThread: () => {
      if (onNewThread) {
        onNewThread();
        return;
      }
      navigate(`/apps/${appId}/chat`);
      onAfterNavigate?.();
    },
    onSwitchToThread: (threadId: string) => {
      navigate(`/apps/${appId}/chat/${threadId}`);
      onAfterNavigate?.();
    },
    onRename: async (threadId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      const updated = await studioApi.updateConversation(threadId, { title: trimmed });
      queryClient.setQueryData<{ conversations: ConversationDto[] }>(
        ['conversations', appId],
        (old) =>
          old
            ? { conversations: old.conversations.map((c) => (c.id === threadId ? updated : c)) }
            : old,
      );
      queryClient.setQueryData<{
        conversation: ConversationDto;
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', threadId], (old) =>
        old ? { ...old, conversation: updated } : old,
      );
      toast.success('会话名称已更新');
    },
    onDelete: async (threadId: string) => {
      await studioApi.deleteConversation(threadId);
      clearDraftConversationId(appId, threadId);
      queryClient.setQueryData<{ conversations: ConversationDto[] }>(
        ['conversations', appId],
        (old) =>
          old
            ? { conversations: old.conversations.filter((c) => c.id !== threadId) }
            : old,
      );
      queryClient.removeQueries({ queryKey: ['conversation', threadId] });
      if (activeConvId === threadId) {
        navigate(`/apps/${appId}/chat`, { replace: true });
      }
      toast.success('已删除会话');
    },
  };
}
