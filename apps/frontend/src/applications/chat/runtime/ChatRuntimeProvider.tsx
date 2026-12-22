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
import {
  AssistantRuntimeProvider,
  useExternalStoreRuntime,
  type AssistantRuntime,
} from '@assistant-ui/react';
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
import type {
  ComposerDraft,
  ComposerQuoteAction,
} from '@/features/conversation/extensions/chat-slot-context';
import { studioApi } from '@/lib/api';
import { createStudioAttachmentAdapter } from './adapters/attachment-adapter';
import {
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
  const pendingCreatedConvRef = useRef<ConversationDto | null>(null);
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

  const submitConversationMessage = useCallback(
    async (payload: SubmitConversationMessageInput) => {
      const targetConvId = await ensureConversationId(payload.content);
      if (activeConvId !== targetConvId) {
        setActiveConvId(targetConvId);
        navigate(`/apps/${appId}/chat/${targetConvId}`, { replace: true });
      }
      const res = await studioApi.sendMessage(targetConvId, {
        content: payload.content,
        ...(payload.attachmentIds?.length ? { attachmentIds: payload.attachmentIds } : {}),
        ...(payload.references?.length ? { references: payload.references } : {}),
        ...(payload.intent ? { intent: payload.intent } : {}),
        ...(payload.confirmed ? { confirmed: true } : {}),
        ...(modelOptionsRef.current.modelId ? { modelOptions: modelOptionsRef.current } : {}),
        clientRequestId: createClientRequestId(),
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
      if (pendingCreatedConvRef.current?.id === targetConvId) {
        pendingCreatedConvRef.current = null;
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
      }),
    [
      appId,
      activeConvId,
      conversationsQuery.data?.conversations,
      conversationsQuery.isLoading,
      queryClient,
      navigate,
      onAfterNavigate,
    ],
  );

  const attachmentAdapter = useMemo(
    () =>
      createStudioAttachmentAdapter((titleHint) =>
        ensureConversationId(titleHint, { deferNavigation: true }),
      ),
    [ensureConversationId],
  );

  const runtime = useExternalStoreRuntime<MessageDto>({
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
      const text = append.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      const attachmentIds = (append.attachments ?? []).map((att) => att.id).filter(Boolean);
      if ((!text && attachmentIds.length === 0) || sendingRef.current || isMainAgentStreaming) return;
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
    ],
  );

  return (
    <StudioChatRuntimeContext.Provider value={value}>
      <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>
    </StudioChatRuntimeContext.Provider>
  );
}
