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
  ContextReference,
  ConversationDto,
  MessageDto,
  MessageIntent,
  ModelRuntimeOptionsDto,
  SuggestedFollowup,
} from '@studio/contracts';
import type { ChatConnectionState } from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import type { MessageFeedbackRating } from '@/components/blocks/ai-elements/MessageActionBar';
import {
  citationToContextReference,
  saveComposerDraft,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import {
  buildQuoteReference,
  createClientRequestId,
  MAX_QUOTE_EXCERPT_CHARS,
  readAppendQuote,
} from '@/features/conversation/conversation-helpers';
import type {
  ComposerDraft,
  ComposerQuoteAction,
} from '@/features/conversation/extensions/chat-slot-context';
import { studioApi } from '@/lib/api';

export type ConfiguredModelItem = Awaited<ReturnType<typeof studioApi.listModels>>['models'][number];
import { createStudioAttachmentAdapter } from './adapters/attachment-adapter';
import {
  cancelConversationTurn,
  upsertSentMessagesCache,
  type ConversationDetailCache,
  type SubmitConversationMessageInput,
} from './adapters/command-adapter';
import { useConversationEventProjector } from './adapters/event-projector';
import { convertStudioMessageToThreadMessage } from './adapters/message-adapter';
import { createStudioThreadListAdapter } from './adapters/thread-adapter';

const MODEL_OPTIONS_STORAGE_KEY = 'studio.chat.modelOptions.v1';

function loadSavedModelOptions(): ModelRuntimeOptionsDto {
  try {
    const raw = localStorage.getItem(MODEL_OPTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next: ModelRuntimeOptionsDto = {};
    if (typeof parsed.modelId === 'string' && parsed.modelId.trim()) {
      next.modelId = parsed.modelId.trim();
    }
    if (
      parsed.reasoningEffort === 'low' ||
      parsed.reasoningEffort === 'medium' ||
      parsed.reasoningEffort === 'high'
    ) {
      next.reasoningEffort = parsed.reasoningEffort;
    }
    if (typeof parsed.enableVision === 'boolean') {
      next.enableVision = parsed.enableVision;
    }
    return next;
  } catch {
    return {};
  }
}

function saveModelOptions(next: ModelRuntimeOptionsDto): void {
  try {
    localStorage.setItem(MODEL_OPTIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略隐私模式或存储配额异常
  }
}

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
  const [pendingExecuteFollowup, setPendingExecuteFollowup] = useState<SuggestedFollowup | null>(
    null,
  );
  const [modelOptions, setModelOptionsState] = useState<ModelRuntimeOptionsDto>(
    loadSavedModelOptions,
  );

  const activeConvIdRef = useRef<string | null>(activeConvId);
  activeConvIdRef.current = activeConvId;
  const pendingCreateConvRef = useRef<Promise<string> | null>(null);
  const pendingCreatedConvRef = useRef<ConversationDto | null>(null);
  const sendingRef = useRef(false);
  const modelOptionsRef = useRef<ModelRuntimeOptionsDto>(modelOptions);
  modelOptionsRef.current = modelOptions;
  const pendingFollowupRef = useRef<{ prompt: string; intent: MessageIntent } | null>(null);
  const composerRestoreRef = useRef<((draft: ComposerDraft) => void) | null>(null);
  const composerQuoteActionRef = useRef<ComposerQuoteAction | null>(null);
  const workflowListenersRef = useRef(
    new Set<(info: { runId: string; workflowName?: string }) => void>(),
  );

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
  const conversationAttachments = useMemo(
    () => detailQuery.data?.attachments ?? [],
    [detailQuery.data?.attachments],
  );
  const isMainAgentStreaming = messages.some(
    (m) => m.role === 'assistant' && m.metadata?.status === 'streaming',
  );

  const modelsQuery = useQuery({
    queryKey: ['models'],
    queryFn: () => studioApi.listModels(),
    staleTime: 60_000,
  });
  const availableModels = useMemo(
    () => modelsQuery.data?.models ?? [],
    [modelsQuery.data?.models],
  );

  useEffect(() => {
    if (!modelsQuery.isFetched || availableModels.length === 0) return;
    const currentId = modelOptionsRef.current.modelId;
    if (currentId && !availableModels.some((m) => m.id === currentId)) {
      const fallback = availableModels.find((m) => m.isDefault) ?? availableModels[0];
      if (fallback) {
        const next: ModelRuntimeOptionsDto = {
          modelId: fallback.id,
          reasoningEffort: fallback.defaultParams?.reasoningEffort ?? 'medium',
          enableVision: fallback.capabilities.vision,
        };
        setModelOptionsState(next);
        saveModelOptions(next);
      }
    }
  }, [modelsQuery.isFetched, availableModels]);

  const handleModelOptionsChange = useCallback((next: ModelRuntimeOptionsDto) => {
    setModelOptionsState(next);
    saveModelOptions(next);
  }, []);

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

  const sendPlainMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sendingRef.current || isMainAgentStreaming) return;
      sendingRef.current = true;
      setSending(true);
      try {
        await submitConversationMessage({ content: trimmed });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '发送消息失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [isMainAgentStreaming, submitConversationMessage],
  );

  const handleCancelTurn = useCallback(async () => {
    const convId = activeConvIdRef.current;
    if (!convId) return;
    try {
      await cancelConversationTurn(convId, queryClient);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '停止生成失败');
    }
  }, [queryClient]);

  const handleRegenerateMessage = useCallback(
    (assistantMessageId: string) => {
      const target = messages.find((m) => m.id === assistantMessageId);
      if (target?.runId || target?.metadata?.kind === 'wakeup_summary') {
        toast.error('已触发工作流的消息请使用「重新汇总」，避免重复触发审批或业务副作用');
        return;
      }
      const idx = messages.findIndex((m) => m.id === assistantMessageId);
      let prompt = '';
      for (let i = idx - 1; i >= 0; i--) {
        if (messages[i]?.role === 'user' && messages[i]?.content.trim()) {
          prompt = messages[i]!.content;
          break;
        }
      }
      if (!prompt) {
        toast.error('未找到可重新生成的上一条用户消息');
        return;
      }
      void sendPlainMessage(prompt);
    },
    [messages, sendPlainMessage],
  );

  const handleResummarizeRun = useCallback(
    async (runId: string) => {
      if (!activeConvId || sendingRef.current || isMainAgentStreaming) return;
      sendingRef.current = true;
      setSending(true);
      try {
        await studioApi.resummarizeRun(activeConvId, runId);
        toast.success('正在基于已有执行结果重新汇总（不会重复触发流程）');
        await queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '重新汇总失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [activeConvId, isMainAgentStreaming, queryClient],
  );

  const handleRerunFromMessage = useCallback(
    (assistantMessageId: string) => {
      const idx = messages.findIndex((m) => m.id === assistantMessageId);
      let prompt = '';
      for (let i = idx - 1; i >= 0; i--) {
        if (messages[i]?.role === 'user' && messages[i]?.content.trim()) {
          prompt = messages[i]!.content;
          break;
        }
      }
      if (!prompt) {
        toast.error('未找到可重新执行的原始任务指令');
        return;
      }
      void sendPlainMessage(prompt);
    },
    [messages, sendPlainMessage],
  );

  const handleFeedbackMessage = useCallback(
    async (messageId: string, rating: MessageFeedbackRating) => {
      if (!activeConvId) return;
      try {
        const updated = await studioApi.submitMessageFeedback(activeConvId, messageId, { rating });
        queryClient.setQueryData<ConversationDetailCache>(['conversation', activeConvId], (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === updated.id ? updated : m)),
          };
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '反馈保存失败');
      }
    },
    [activeConvId, queryClient],
  );

  const handleSubmitClarification = useCallback(
    (values: Record<string, string>) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      const prompt = Object.entries(values)
        .filter(([, v]) => v.trim().length > 0)
        .map(([k, v]) => `${k}=${v.trim()}`)
        .join(', ');
      if (prompt) {
        void sendPlainMessage(prompt);
      }
    },
    [isReadOnlyApp, sendPlainMessage],
  );

  const applyQuoteToComposer = useCallback((quote: { text: string; messageId: string }) => {
    const excerpt = quote.text.trim().slice(0, MAX_QUOTE_EXCERPT_CHARS);
    if (!excerpt || !quote.messageId) return;
    composerQuoteActionRef.current?.setQuote({ text: excerpt, messageId: quote.messageId });
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLTextAreaElement>(
          '[aria-label="Message input"], .aui-composer-input, [data-testid="chat-input"]',
        )
        ?.focus();
    });
  }, []);

  const handleSelectionAction = useCallback(
    async (
      intent: MessageIntent,
      payload: { text: string; messageId: string; prompt: string },
    ): Promise<void> => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再试');
        return;
      }
      const excerpt = payload.text.trim().slice(0, MAX_QUOTE_EXCERPT_CHARS);
      if (!excerpt || !payload.messageId) return;
      sendingRef.current = true;
      setSending(true);
      try {
        await submitConversationMessage({
          content: payload.prompt,
          intent,
          references: [buildQuoteReference({ text: excerpt, messageId: payload.messageId })],
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '局部操作发送失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [isMainAgentStreaming, isReadOnlyApp, submitConversationMessage],
  );

  const handleAskCitation = useCallback(
    (citation: SourceCitationItem) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再试');
        return;
      }
      const reference: ContextReference | null = citationToContextReference(citation);
      if (!reference) {
        toast.error('来源缺少可校验的资源标识，无法追问');
        return;
      }
      const sourceLabel = citation.nodeLabel ?? citation.label;
      sendingRef.current = true;
      setSending(true);
      void submitConversationMessage({
        content: `请基于来源「${sourceLabel}」说明判断依据。`,
        intent: 'explain',
        references: [reference],
      })
        .catch((err) => toast.error(err instanceof Error ? err.message : '来源追问发送失败'))
        .finally(() => {
          sendingRef.current = false;
          setSending(false);
        });
    },
    [isMainAgentStreaming, isReadOnlyApp, submitConversationMessage],
  );

  const handleSuggestedFollowup = useCallback(
    (followup: SuggestedFollowup) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再试');
        return;
      }
      if (followup.intent === 'execute') {
        setPendingExecuteFollowup(followup);
        return;
      }
      pendingFollowupRef.current = { prompt: followup.prompt, intent: followup.intent };
      composerRestoreRef.current?.({ text: followup.prompt, files: [] });
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLTextAreaElement>(
            '[aria-label="Message input"], .aui-composer-input, [data-testid="chat-input"]',
          )
          ?.focus();
      });
    },
    [isMainAgentStreaming, isReadOnlyApp],
  );

  const handleConfirmExecuteFollowup = useCallback(() => {
    const followup = pendingExecuteFollowup;
    if (!followup) return;
    if (sendingRef.current || isMainAgentStreaming) {
      toast.info('正在生成回复，请稍后再试');
      return;
    }
    setPendingExecuteFollowup(null);
    sendingRef.current = true;
    setSending(true);
    void submitConversationMessage({
      content: followup.prompt,
      intent: 'execute',
      confirmed: true,
      ...(followup.references?.length ? { references: followup.references } : {}),
    })
      .catch((err) => toast.error(err instanceof Error ? err.message : '执行推荐追问失败'))
      .finally(() => {
        sendingRef.current = false;
        setSending(false);
      });
  }, [isMainAgentStreaming, pendingExecuteFollowup, submitConversationMessage]);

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
        toast.error(err instanceof Error ? err.message : '发送消息失败，已恢复输入内容');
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
      onModelOptionsChange: handleModelOptionsChange,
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
      handleModelOptionsChange,
      pendingExecuteFollowup,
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
