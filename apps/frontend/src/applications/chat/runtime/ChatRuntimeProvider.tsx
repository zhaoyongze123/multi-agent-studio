import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { AssistantRuntime } from '@assistant-ui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type {
  ApplicationDto,
  AttachmentRefDto,
  ConversationDto,
  MessageDto,
  MessageIntent,
  ModelRuntimeOptionsDto,
  SuggestedFollowup,
} from '@studio/contracts';
import type { ChatConnectionState } from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import type { MessageFeedbackRating } from '@/components/blocks/ai-elements/MessageActionBar';
import { saveComposerDraft, type SourceCitationItem } from '@/components/blocks/ai-elements/chat-utils';
import {
  buildQuoteReference,
  createClientRequestId,
  readAppendQuote,
} from '@/features/conversation/conversation-helpers';
import {
  clearDraftConversationId,
  readDraftConversationId,
  saveDraftConversationId,
} from '@/features/conversation/draft-conversation';
import type {
  ComposerDraft,
  ComposerQuoteAction,
} from '@/features/conversation/extensions/chat-slot-context';
import { studioApi } from '@/lib/api';
import { createStudioAttachmentAdapter } from './adapters/attachment-adapter';
import { extractAppendText } from './append-text';
import { StudioRuntimeProvider, useStudioExternalStoreRuntime } from './StudioRuntimeAssembly';
import {
  buildOptimisticMessages,
  insertOptimisticMessages,
  removeOptimisticMessages,
  upsertSentMessagesCache,
  type ConversationDetailCache,
  type SubmitConversationMessageInput,
} from './adapters/command-adapter';
import { useConversationEventProjector } from './adapters/event-projector';
import { convertStudioMessageToThreadMessage } from './adapters/message-adapter';
import { createStudioThreadListAdapter } from './adapters/thread-adapter';
import { toFriendlySendError } from './send-error';
import { useChatCommands } from './useChatCommands';
import { useChatModelOptions, type ConfiguredModelItem } from './useChatModelOptions';

export type { ConfiguredModelItem };

export interface StudioChatRuntimeContextValue {
  appId: string;
  application: ApplicationDto | undefined;
  appQueryLoading: boolean;
  appQueryError: unknown;
  refetchApp: () => void;
  activeConvId: string | null;
  messages: MessageDto[];
  conversationAttachments: AttachmentRefDto[];
  isDetailLoading: boolean;
  isMainAgentStreaming: boolean;
  sending: boolean;
  isBusy: boolean;
  isReadOnlyApp: boolean;
  streamConnectionState: ChatConnectionState;
  reconnectStream: () => void;
  availableModels: ConfiguredModelItem[];
  modelOptions: ModelRuntimeOptionsDto;
  onModelOptionsChange: (next: ModelRuntimeOptionsDto) => void;
  pendingExecuteFollowup: SuggestedFollowup | null;
  setPendingExecuteFollowup: (followup: SuggestedFollowup | null) => void;
  runtime: AssistantRuntime;
  registerWorkflowListener: (fn: (info: { runId: string; workflowName?: string }) => void) => () => void;
  registerRestoreDraft: (fn: (draft: ComposerDraft) => void) => void;
  registerQuoteAction: (actions: ComposerQuoteAction) => void;
  applyQuoteToComposer: (quote: { text: string; messageId: string }) => void;
  submitConversationMessage: (payload: SubmitConversationMessageInput) => Promise<void>;
  sendPlainMessage: (text: string) => Promise<void>;
  handleCancelTurn: () => Promise<void>;
  handleRegenerateMessage: (assistantMessageId: string) => void;
  handleResummarizeRun: (runId: string) => Promise<void>;
  handleRerunFromMessage: (assistantMessageId: string) => void;
  handleFeedbackMessage: (messageId: string, rating: MessageFeedbackRating) => Promise<void>;
  handleSubmitClarification: (values: Record<string, string>) => void;
  handleAskCitation: (citation: SourceCitationItem) => void;
  handleSuggestedFollowup: (followup: SuggestedFollowup) => void;
  handleConfirmExecuteFollowup: () => void;
  handleSelectionAction: (
    intent: MessageIntent,
    payload: { text: string; messageId: string; prompt: string },
  ) => Promise<void>;
  refreshConversation: () => void;
  /** 预热创建或复用当前应用唯一的空会话并进入，用于「新建对话」入口 */
  startNewConversation: (options?: { replace?: boolean }) => Promise<void>;
}

const StudioChatRuntimeContext = createContext<StudioChatRuntimeContextValue | null>(null);

export function useStudioChatRuntime(): StudioChatRuntimeContextValue {
  const ctx = useContext(StudioChatRuntimeContext);
  if (!ctx) {
    throw new Error('useStudioChatRuntime must be used within ChatRuntimeProvider');
  }
  return ctx;
}

export function useOptionalStudioChatRuntime(): StudioChatRuntimeContextValue | null {
  return useContext(StudioChatRuntimeContext);
}

export function ChatRuntimeProvider({
  appId,
  initialConvId,
  onAfterNavigate,
  children,
}: {
  appId: string;
  initialConvId?: string;
  onAfterNavigate?: () => void;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConvId ?? null);
  const [sending, setSending] = useState(false);

  const activeConvIdRef = useRef<string | null>(activeConvId);
  activeConvIdRef.current = activeConvId;
  const pendingCreateConvRef = useRef<Promise<string> | null>(null);
  const pendingDraftConvRef = useRef<Promise<string> | null>(null);
  const pendingCreatedConvRef = useRef<ConversationDto | null>(null);
  const prewarmAttemptedAppRef = useRef<string | null>(null);
  const onAfterNavigateRef = useRef(onAfterNavigate);
  onAfterNavigateRef.current = onAfterNavigate;
  const sendingRef = useRef(false);
  const { availableModels, modelOptions, modelOptionsRef, onModelOptionsChange } =
    useChatModelOptions();
  const pendingFollowupRef = useRef<{ prompt: string; intent: MessageIntent } | null>(null);
  const composerRestoreRef = useRef<((draft: ComposerDraft) => void) | null>(null);
  const composerQuoteActionRef = useRef<ComposerQuoteAction | null>(null);
  const workflowListenersRef = useRef(
    new Set<(info: { runId: string; workflowName?: string }) => void>(),
  );
  const syncedFollowupMsgIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setActiveConvId(initialConvId ?? null);
  }, [initialConvId, appId]);

  const cachedApp = (() => {
    const published = queryClient.getQueryData<{ applications: ApplicationDto[] }>([
      'applications',
      'published',
    ]);
    const fromPublished = published?.applications.find((a) => a.id === appId);
    if (fromPublished) return fromPublished;
    const all = queryClient.getQueryData<{ applications: ApplicationDto[] }>(['applications']);
    return all?.applications.find((a) => a.id === appId);
  })();
  const cachedUpdatedAt =
    queryClient.getQueryState(['applications', 'published'])?.dataUpdatedAt ||
    queryClient.getQueryState(['applications'])?.dataUpdatedAt;

  const appQuery = useQuery({
    queryKey: ['application', appId],
    queryFn: () => studioApi.getApplication(appId),
    enabled: Boolean(appId),
    initialData: cachedApp,
    initialDataUpdatedAt: cachedApp ? cachedUpdatedAt : undefined,
    staleTime: 60_000,
  });
  const application = appQuery.data;
  const isReadOnlyApp =
    application?.status === 'disabled' || application?.status === 'archived';

  const conversationsQuery = useQuery({
    queryKey: ['conversations', appId],
    queryFn: () => studioApi.listConversations(appId),
    enabled: Boolean(appId),
  });

  const detailQuery = useQuery({
    queryKey: ['conversation', activeConvId],
    queryFn: () => studioApi.getConversation(activeConvId!),
    enabled: Boolean(activeConvId),
  });

  const messages = useMemo(() => detailQuery.data?.messages ?? [], [detailQuery.data?.messages]);

  useEffect(() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (!activeConvId || !lastAssistant || lastAssistant.metadata?.status === 'streaming') {
      return;
    }
    if (Array.isArray(lastAssistant.suggestedFollowups) && lastAssistant.suggestedFollowups.length > 0) {
      syncedFollowupMsgIdsRef.current.add(lastAssistant.id);
      return;
    }
    if (syncedFollowupMsgIdsRef.current.has(lastAssistant.id)) {
      return;
    }
    const t1 = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
    }, 600);
    const t2 = setTimeout(() => {
      syncedFollowupMsgIdsRef.current.add(lastAssistant.id);
      void queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
    }, 2000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [activeConvId, messages, queryClient]);
  const conversationAttachments = useMemo(
    () => detailQuery.data?.attachments ?? [],
    [detailQuery.data?.attachments],
  );
  const isMainAgentStreaming = messages.some(
    (m) => m.role === 'assistant' && m.metadata?.status === 'streaming',
  );

  const notifyWorkflowStarted = useCallback(
    (info: { runId: string; workflowName?: string }) => {
      for (const listener of workflowListenersRef.current) {
        listener(info);
      }
    },
    [],
  );

  const registerWorkflowListener = useCallback(
    (fn: (info: { runId: string; workflowName?: string }) => void) => {
      workflowListenersRef.current.add(fn);
      return () => {
        workflowListenersRef.current.delete(fn);
      };
    },
    [],
  );

  const convStream = useConversationEventProjector({
    conversationId: activeConvId,
    applicationId: appId,
    onWorkflowStarted: notifyWorkflowStarted,
  });

  const ensureConversationId = useCallback(
    async (
      titleHint?: string,
      options?: { deferNavigation?: boolean },
    ): Promise<string> => {
      if (activeConvIdRef.current) return activeConvIdRef.current;
      if (pendingCreateConvRef.current) return pendingCreateConvRef.current;
      const promise = (async () => {
        const created = await studioApi.createConversation(appId, {
          title: titleHint ? titleHint.slice(0, 40) : '新对话',
        });
        pendingCreatedConvRef.current = created;
        queryClient.setQueryData<ConversationDetailCache>(
          ['conversation', created.id],
          (old) => old ?? { conversation: created, messages: [], attachments: [] },
        );
        activeConvIdRef.current = created.id;
        if (!options?.deferNavigation) {
          setActiveConvId(created.id);
          navigate(`/apps/${appId}/chat/${created.id}`, { replace: true });
        }
        return created.id;
      })();
      pendingCreateConvRef.current = promise;
      try {
        return await promise;
      } finally {
        pendingCreateConvRef.current = null;
      }
    },
    [appId, navigate, queryClient],
  );

  /**
   * 获取当前应用唯一的空会话（预热会话）：
   * 优先复用当前空会话 → 再复用已记录的空会话 → 都没有才新建，保证同一应用最多一个无消息会话。
   */
  const ensureDraftConversation = useCallback(async (): Promise<string> => {
    if (pendingDraftConvRef.current) return pendingDraftConvRef.current;
    const promise = (async () => {
      const currentId = activeConvIdRef.current;
      const draftId = readDraftConversationId(appId);

      // 当前会话就是已记录的预热草稿会话：仍为空且未在发送时直接复用
      if (draftId && draftId === currentId && !sendingRef.current) {
        let detail = queryClient.getQueryData<ConversationDetailCache>([
          'conversation',
          currentId,
        ]);
        if (!detail) {
          try {
            detail = await studioApi.getConversation(currentId);
            queryClient.setQueryData<ConversationDetailCache>(
              ['conversation', currentId],
              detail,
            );
          } catch {
            detail = undefined;
          }
        }
        if (detail && detail.messages.length === 0) {
          activeConvIdRef.current = currentId;
          return currentId;
        }
        // 当前草稿会话已写入消息或正在发送：清理标记后新建
        clearDraftConversationId(appId, draftId);
      } else if (draftId && draftId !== currentId) {
        const cachedDraft = queryClient.getQueryData<ConversationDetailCache>([
          'conversation',
          draftId,
        ]);
        if (cachedDraft && cachedDraft.messages.length === 0) {
          activeConvIdRef.current = draftId;
          return draftId;
        }
        if (!cachedDraft) {
          try {
            const detail = await studioApi.getConversation(draftId);
            if (detail.conversation.applicationId === appId && detail.messages.length === 0) {
              queryClient.setQueryData<ConversationDetailCache>(['conversation', draftId], detail);
              activeConvIdRef.current = draftId;
              return draftId;
            }
          } catch {
            // 草稿会话已被删除或无权访问，下面重新创建
          }
        }
        clearDraftConversationId(appId, draftId);
      } else if (draftId && draftId === currentId) {
        // 发送中的草稿会话不再复用，清理标记后新建
        clearDraftConversationId(appId, draftId);
      }

      const created = await studioApi.createConversation(appId, { title: '新对话' });
      queryClient.setQueryData<ConversationDetailCache>(
        ['conversation', created.id],
        (old) => old ?? { conversation: created, messages: [], attachments: [] },
      );
      queryClient.setQueryData<{ conversations: ConversationDto[] }>(
        ['conversations', appId],
        (old) => ({
          conversations: [created, ...(old?.conversations ?? []).filter((c) => c.id !== created.id)],
        }),
      );
      saveDraftConversationId(appId, created.id);
      activeConvIdRef.current = created.id;
      return created.id;
    })();
    pendingDraftConvRef.current = promise;
    try {
      return await promise;
    } finally {
      pendingDraftConvRef.current = null;
    }
  }, [appId, queryClient]);

  const startNewConversation = useCallback(
    async (options?: { replace?: boolean }) => {
      try {
        const previousId = activeConvIdRef.current;
        const convId = await ensureDraftConversation();
        const shouldNavigate = convId !== previousId;
        setActiveConvId(convId);
        if (shouldNavigate) {
          navigate(`/apps/${appId}/chat/${convId}`, { replace: options?.replace });
        }
        onAfterNavigateRef.current?.();
      } catch {
        toast.error('新建对话失败，请稍后重试');
      }
    },
    [appId, ensureDraftConversation, navigate],
  );

  // 进入新会话态（/apps/:appId/chat）时预热唯一空会话，让 SSE 在首次发送前建立连接，
  // 避免后端 message.created 落在连接建立前丢失导致发送后空白。
  useEffect(() => {
    if (initialConvId) {
      prewarmAttemptedAppRef.current = null;
      return;
    }
    if (!appId || !application || isReadOnlyApp) return;
    if (prewarmAttemptedAppRef.current === appId) return;
    prewarmAttemptedAppRef.current = appId;
    void startNewConversation({ replace: true });
  }, [initialConvId, appId, application, isReadOnlyApp, startNewConversation]);

  // 空会话一旦写入消息（SSE message.created 或接口返回），立即清除草稿标记，允许后续再新建
  useEffect(() => {
    if (!activeConvId || messages.length === 0) return;
    clearDraftConversationId(appId, activeConvId);
  }, [activeConvId, messages.length, appId]);

  const submitConversationMessage = useCallback(
    async (payload: SubmitConversationMessageInput) => {
      const targetConvId = await ensureConversationId(payload.content);
      if (activeConvId !== targetConvId) {
        setActiveConvId(targetConvId);
        navigate(`/apps/${appId}/chat/${targetConvId}`, { replace: true });
      }
      const clientRequestId = createClientRequestId();
      const optimistic = buildOptimisticMessages({
        targetConvId,
        content: payload.content,
        attachments: payload.attachments,
        references: payload.references,
        intent: payload.intent,
        clientRequestId,
      });
      insertOptimisticMessages({ queryClient, targetConvId, ...optimistic });
      try {
        const res = await studioApi.sendMessage(targetConvId, {
          content: payload.content,
          ...(payload.attachmentIds?.length ? { attachmentIds: payload.attachmentIds } : {}),
          ...(payload.references?.length ? { references: payload.references } : {}),
          ...(payload.intent ? { intent: payload.intent } : {}),
          ...(payload.confirmed ? { confirmed: true } : {}),
          ...(modelOptionsRef.current.modelId ? { modelOptions: modelOptionsRef.current } : {}),
          clientRequestId,
        });
        if (res.run?.runId) {
          notifyWorkflowStarted({ runId: res.run.runId });
        }
        upsertSentMessagesCache({
          queryClient,
          appId,
          targetConvId,
          userMessage: res.userMessage,
          assistantMessage: res.assistantMessage,
          pendingCreatedConversation: pendingCreatedConvRef.current,
        });
        // SSE 未及时替换的乐观消息在真实消息落库后清理，避免重复
        removeOptimisticMessages({ queryClient, targetConvId, clientRequestId });
        clearDraftConversationId(appId, targetConvId);
        if (pendingCreatedConvRef.current?.id === targetConvId) {
          pendingCreatedConvRef.current = null;
        }
      } catch (err) {
        removeOptimisticMessages({ queryClient, targetConvId, clientRequestId });
        throw err;
      }
    },
    [activeConvId, appId, ensureConversationId, navigate, notifyWorkflowStarted, queryClient],
  );

  const {
    pendingExecuteFollowup,
    setPendingExecuteFollowup,
    sendPlainMessage,
    handleCancelTurn,
    handleRegenerateMessage,
    handleResummarizeRun,
    handleRerunFromMessage,
    handleFeedbackMessage,
    handleSubmitClarification,
    applyQuoteToComposer,
    handleSelectionAction,
    handleAskCitation,
    handleSuggestedFollowup,
    handleConfirmExecuteFollowup,
  } = useChatCommands({
    activeConvId,
    activeConvIdRef,
    messages,
    isMainAgentStreaming,
    isReadOnlyApp,
    queryClient,
    submitConversationMessage,
    composerRestoreRef,
    composerQuoteActionRef,
    pendingFollowupRef,
    sendingRef,
    setSending,
  });

  const threadListAdapter = useMemo(
    () =>
      createStudioThreadListAdapter({
        appId,
        activeConvId: activeConvId ?? undefined,
        conversations: conversationsQuery.data?.conversations ?? [],
        isLoading: conversationsQuery.isLoading,
        queryClient,
        navigate,
        onAfterNavigate,
        onNewThread: () => {
          void startNewConversation();
        },
      }),
    [
      appId,
      activeConvId,
      conversationsQuery.data?.conversations,
      conversationsQuery.isLoading,
      queryClient,
      navigate,
      onAfterNavigate,
      startNewConversation,
    ],
  );

  const attachmentAdapter = useMemo(
    () =>
      createStudioAttachmentAdapter(async (titleHint) => {
        if (activeConvIdRef.current) return activeConvIdRef.current;
        // 无活动会话时等待/复用预热空会话，避免与「新建对话」并发创建出多个空会话
        if (!titleHint) return ensureDraftConversation();
        return ensureConversationId(titleHint, { deferNavigation: true });
      }),
    [ensureConversationId, ensureDraftConversation],
  );

  const runtime = useStudioExternalStoreRuntime<MessageDto>({
    isRunning: sending || isMainAgentStreaming,
    isLoading:
      Boolean(activeConvId) &&
      (detailQuery.isLoading || (!detailQuery.isFetched && messages.length === 0)),
    messages,
    adapters: {
      threadList: threadListAdapter,
      attachments: attachmentAdapter,
    },
    convertMessage: convertStudioMessageToThreadMessage,
    onNew: async (append) => {
      const text = extractAppendText(append.content);
      const attachmentIds = (append.attachments ?? []).map((att) => att.id).filter(Boolean);
      if ((!text && attachmentIds.length === 0) || sendingRef.current || isMainAgentStreaming) return;
      const optimisticAttachments = (append.attachments ?? [])
        .filter((att) => Boolean(att.id))
        .map((att) => ({
          id: att.id,
          name: att.name,
          mimeType: att.contentType ?? 'application/octet-stream',
          sizeBytes: att.file?.size ?? 0,
        }));
      const quote = readAppendQuote(append);
      const pendingFollowup = pendingFollowupRef.current;
      const followupIntent =
        !quote && pendingFollowup && pendingFollowup.prompt.trim() === text
          ? pendingFollowup.intent
          : undefined;
      pendingFollowupRef.current = null;
      sendingRef.current = true;
      setSending(true);
      try {
        await submitConversationMessage({
          content: text,
          attachmentIds,
          attachments: optimisticAttachments,
          ...(quote
            ? { references: [buildQuoteReference(quote)], intent: 'ask' as MessageIntent }
            : followupIntent
              ? { intent: followupIntent }
              : {}),
        });
        saveComposerDraft(`new:${appId}`, { text: '' });
        if (activeConvIdRef.current) {
          saveComposerDraft(`conv:${activeConvIdRef.current}`, { text: '' });
        }
      } catch (err) {
        const failedFiles = (append.attachments ?? [])
          .map((att) => att.file)
          .filter((f): f is File => Boolean(f));
        composerRestoreRef.current?.({
          text,
          files: failedFiles,
          ...(quote ? { quote } : {}),
        });
        toast.error(toFriendlySendError(err));
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    onCancel: handleCancelTurn,
  });

  const registerRestoreDraft = useCallback((fn: (draft: ComposerDraft) => void) => {
    composerRestoreRef.current = fn;
  }, []);

  const registerQuoteAction = useCallback((actions: ComposerQuoteAction) => {
    composerQuoteActionRef.current = actions;
  }, []);

  const refreshConversation = useCallback(() => {
    if (activeConvId) {
      void queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
    }
  }, [activeConvId, queryClient]);

  const value = useMemo<StudioChatRuntimeContextValue>(
    () => ({
      appId,
      application,
      appQueryLoading: appQuery.isLoading,
      appQueryError: appQuery.isError ? (appQuery.error ?? '未找到对应应用') : null,
      refetchApp: () => void appQuery.refetch(),
      activeConvId,
      messages,
      conversationAttachments,
      isDetailLoading: detailQuery.isLoading,
      isMainAgentStreaming,
      sending,
      isBusy: sending || isMainAgentStreaming,
      isReadOnlyApp,
      streamConnectionState: convStream.connectionState,
      reconnectStream: convStream.reconnect,
      availableModels,
      modelOptions,
      onModelOptionsChange,
      pendingExecuteFollowup,
      setPendingExecuteFollowup,
      runtime,
      registerWorkflowListener,
      registerRestoreDraft,
      registerQuoteAction,
      applyQuoteToComposer,
      submitConversationMessage,
      sendPlainMessage,
      handleCancelTurn,
      handleRegenerateMessage,
      handleResummarizeRun,
      handleRerunFromMessage,
      handleFeedbackMessage,
      handleSubmitClarification,
      handleAskCitation,
      handleSuggestedFollowup,
      handleConfirmExecuteFollowup,
      handleSelectionAction,
      refreshConversation,
      startNewConversation,
    }),
    [
      appId,
      application,
      appQuery,
      activeConvId,
      messages,
      conversationAttachments,
      detailQuery.isLoading,
      isMainAgentStreaming,
      sending,
      isReadOnlyApp,
      convStream.connectionState,
      convStream.reconnect,
      availableModels,
      modelOptions,
      onModelOptionsChange,
      pendingExecuteFollowup,
      setPendingExecuteFollowup,
      runtime,
      registerWorkflowListener,
      registerRestoreDraft,
      registerQuoteAction,
      applyQuoteToComposer,
      submitConversationMessage,
      sendPlainMessage,
      handleCancelTurn,
      handleRegenerateMessage,
      handleResummarizeRun,
      handleRerunFromMessage,
      handleFeedbackMessage,
      handleSubmitClarification,
      handleAskCitation,
      handleSuggestedFollowup,
      handleConfirmExecuteFollowup,
      handleSelectionAction,
      refreshConversation,
      startNewConversation,
    ],
  );

  return (
    <StudioChatRuntimeContext.Provider value={value}>
      <StudioRuntimeProvider runtime={runtime}>{children}</StudioRuntimeProvider>
    </StudioChatRuntimeContext.Provider>
  );
}
