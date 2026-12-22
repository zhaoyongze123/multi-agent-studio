import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { GripVertical, PanelRight, PanelRightClose } from 'lucide-react';
import { toast } from 'sonner';
import { sanitizeSuggestedFollowups } from '@studio/contracts';
import { ConnectionStatusBanner } from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import { IconActionButton } from '@/components/composite/IconActionButton';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { ApplicationWelcome } from '@/features/conversation/extensions/ApplicationWelcome';
import { ChatSlotContext } from '@/features/conversation/extensions/chat-slot-context';
import { ComposerModelExtra } from '@/features/conversation/extensions/ComposerModelExtra';
import { MessageSelectionToolbar } from '@/features/conversation/SelectionToolbar';
import { useViewportMode } from '@/hooks/useViewportMode';
import { studioApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { CanvasWorkspaceProvider } from '@/stores/runtime-store';
import { StudioMessageContext, type StudioMessageContextValue } from './extensions/message/MessageContext';
import { StudioAssistantMessage } from './extensions/message/StudioAssistantMessage';
import { StudioUserMessage } from './extensions/message/StudioUserMessage';
import { useRunWorkspace } from './extensions/workspace/useRunWorkspace';
import { useStudioChatRuntime } from './runtime/ChatRuntimeProvider';
import { StudioThread } from './StudioThread';

const TabbedSideWorkspace = lazy(() =>
  import('@/features/conversation/TabbedSideWorkspace').then((m) => ({
    default: m.TabbedSideWorkspace,
  })),
);

export function ChatApplication() {
  return (
    <CanvasWorkspaceProvider mode="live">
      <ChatApplicationInner />
    </CanvasWorkspaceProvider>
  );
}

function ChatApplicationInner() {
  const chat = useStudioChatRuntime();
  const application = chat.application!;
  const activeConvId = chat.activeConvId;
  const messages = chat.messages;

  const viewportMode = useViewportMode();
  const isNarrowViewport = viewportMode !== 'desktop';

  const {
    liveRunId,
    inspectedRunId,
    stream,
    liveSnapshot,
    isRunActive,
    cancelling,
    panelOpen,
    setPanelOpen,
    maximized,
    setMaximized,
    tabs,
    activeTabId,
    setActiveTabId,
    panelWidthPct,
    isDraggingPanel,
    hasOpenedPanel,
    workspaceRowRef,
    sideOverlayVisible,
    conversationRuns,
    handleCloseTab,
    handleOpenNodeTab,
    handleFocusNodeFromChat,
    handleFocusEdgeFromChat,
    handleOpenArtifactTab,
    handleDownloadArtifact,
    handleOpenTopology,
    handleOpenAttachmentTab,
    handleResolveHumanTask,
    handleCancelRun,
    startPanelResize,
  } = useRunWorkspace({
    activeConvId,
    applicationName: application.name,
    messages,
    isNarrowViewport,
    registerWorkflowListener: chat.registerWorkflowListener,
  });

  const agentsCatalogQuery = useQuery({
    queryKey: ['agents'],
    queryFn: () => studioApi.listAgents(),
    staleTime: 5 * 60_000,
  });
  const agentCatalog = useMemo(
    () => new Map((agentsCatalogQuery.data?.agents ?? []).map((a) => [a.agentId, a])),
    [agentsCatalogQuery.data?.agents],
  );

  const readOnlyNotice =
    application.status === 'disabled'
      ? '该应用当前已停用，禁止发起新任务，所有历史对话与执行记录保持只读可查。'
      : application.status === 'archived'
        ? '该应用已归档，仅保留历史对话与审计回放，不可继续发送新消息。'
        : null;

  const configuredSuggestions = useMemo(() => {
    if (application.suggestedPrompts && application.suggestedPrompts.length > 0) {
      return application.suggestedPrompts;
    }
    return [
      '你好，你能帮我做什么？',
      '请核对批次 BATCH-2026-001 的出库实发与开票差异，并通过后发起审批。',
      '请使用「' + application.name + '」执行一次标准业务任务',
    ];
  }, [application.name, application.suggestedPrompts]);

  const handleLocateMessage = useCallback((messageId: string) => {
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(messageId)
        : messageId.replace(/"/g, '\\"');
    const el = document.querySelector<HTMLElement>(`[data-message-id="${escaped}"]`);
    if (!el) {
      toast.info('原消息不在当前会话或尚未加载，无法定位');
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-[var(--primary)]', 'rounded-xl');
    window.setTimeout(() => {
      el.classList.remove('ring-2', 'ring-[var(--primary)]', 'rounded-xl');
    }, 1500);
  }, []);

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const lastAssistantMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'assistant') return messages[i]!;
    }
    return null;
  }, [messages]);
  const lastAssistantMessageId = lastAssistantMsg?.id ?? null;

  const latestSuggestedFollowups = useMemo(() => {
    if (
      !lastAssistantMsg ||
      lastAssistantMsg.metadata?.status === 'streaming' ||
      chat.isBusy ||
      chat.isReadOnlyApp
    ) {
      return [];
    }
    return sanitizeSuggestedFollowups(lastAssistantMsg.suggestedFollowups).filter(
      (f) => f.intent !== 'execute',
    );
  }, [chat.isBusy, chat.isReadOnlyApp, lastAssistantMsg]);

  const messageContextValue = useMemo<StudioMessageContextValue>(
    () => ({
      applicationName: application.name,
      applicationAvatar: application.avatar,
      agentCatalog,
      messages,
      messageById,
      lastAssistantMessageId,
      isBusy: chat.isBusy,
      isReadOnlyApp: chat.isReadOnlyApp,
      activeRunId: liveRunId,
      streamDsl: stream.dsl,
      pendingHumanTasks: stream.humanTasks,
      onFocusNode: handleFocusNodeFromChat,
      onInspectNode: handleOpenNodeTab,
      onFocusEdge: handleFocusEdgeFromChat,
      onSelectArtifact: handleOpenArtifactTab,
      onDownloadArtifact: (art, rId) => void handleDownloadArtifact(art, rId),
      onOpenTopology: handleOpenTopology,
      onAskCitation: chat.handleAskCitation,
      onSuggestedFollowup: chat.handleSuggestedFollowup,
      onResolveHumanTask: handleResolveHumanTask,
      onOpenAttachmentTab: handleOpenAttachmentTab,
      onRegenerateMessage: chat.handleRegenerateMessage,
      onResummarizeRun: (rId) => void chat.handleResummarizeRun(rId),
      onRerunFromMessage: chat.handleRerunFromMessage,
      onFeedbackMessage: (mId, rating) => void chat.handleFeedbackMessage(mId, rating),
      onSubmitClarification: chat.handleSubmitClarification,
      onLocateMessage: handleLocateMessage,
      onQuoteMessage: chat.applyQuoteToComposer,
      onSelectionAction: chat.handleSelectionAction,
      onRefreshConversation: chat.refreshConversation,
    }),
    [
      application.name,
      application.avatar,
      agentCatalog,
      messages,
      messageById,
      lastAssistantMessageId,
      chat,
      liveRunId,
      stream.dsl,
      stream.humanTasks,
      handleFocusNodeFromChat,
      handleOpenNodeTab,
      handleFocusEdgeFromChat,
      handleOpenArtifactTab,
      handleDownloadArtifact,
      handleOpenTopology,
      handleResolveHumanTask,
      handleOpenAttachmentTab,
      handleLocateMessage,
    ],
  );

  const mappedRunConnectionState =
    stream.connectionState === 'closed' ? 'connected' : stream.connectionState;
  const effectiveConnectionState =
    liveRunId && stream.connectionState !== 'connected'
      ? mappedRunConnectionState
      : chat.streamConnectionState;

  const handleReconnectAll = useCallback(() => {
    chat.reconnectStream();
    if (liveRunId) stream.retry();
  }, [chat, liveRunId, stream]);

  const sideWorkspace = (
    <Suspense
      fallback={
        <aside className="flex h-full min-h-0 flex-col border-l border-[var(--border)] bg-[var(--card)]">
          <div className="flex h-11 items-center gap-2 border-b border-[var(--border)] px-3">
            <Skeleton className="h-6 w-20 rounded-md" />
            <Skeleton className="h-6 w-24 rounded-md" />
          </div>
          <div className="flex flex-1 flex-col gap-3 p-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </aside>
      }
    >
      <TabbedSideWorkspace
        conversationId={activeConvId}
        runId={inspectedRunId}
        liveRunId={liveRunId}
        dsl={stream.dsl}
        connectionState={stream.connectionState}
        streamError={stream.error}
        onRetryStream={stream.retry}
        attachments={chat.conversationAttachments}
        conversationRuns={conversationRuns}
        tabs={tabs}
        activeTabId={activeTabId}
        maximized={maximized}
        isFullscreenMobile={isNarrowViewport}
        onSelectTab={setActiveTabId}
        onCloseTab={handleCloseTab}
        onOpenNodeTab={(nodeId, label) =>
          handleOpenNodeTab(nodeId, inspectedRunId ?? undefined, label)
        }
        onOpenArtifactTab={(art) => handleOpenArtifactTab(art)}
        onOpenAttachmentTab={handleOpenAttachmentTab}
        onOpenTopologyTab={(targetRunId, title) => handleOpenTopology(targetRunId, title)}
        onToggleMaximize={() => setMaximized((m) => !m)}
        onClose={() => {
          setMaximized(false);
          setPanelOpen(false);
        }}
      />
    </Suspense>
  );

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlayReturnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (sideOverlayVisible) {
      overlayReturnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      overlayRef.current?.focus();
    } else if (overlayReturnFocusRef.current) {
      if (overlayReturnFocusRef.current.isConnected) overlayReturnFocusRef.current.focus();
      overlayReturnFocusRef.current = null;
    }
  }, [sideOverlayVisible]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (maximized) {
        e.preventDefault();
        setMaximized(false);
      } else if (chat.isMainAgentStreaming) {
        e.preventDefault();
        void chat.handleCancelTurn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [maximized, setMaximized, chat]);

  return (
    <div
      ref={workspaceRowRef}
      className="relative flex min-h-0 flex-1 overflow-hidden bg-[var(--background)]"
    >
      <div
        className={cn(
          'flex h-full min-h-0 min-w-0 flex-col overflow-hidden',
          sideOverlayVisible
            ? 'pointer-events-none w-0 flex-none opacity-0'
            : 'flex-1',
          !isDraggingPanel &&
            'transition-[flex-grow,width,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
        )}
        inert={sideOverlayVisible || undefined}
        aria-hidden={sideOverlayVisible || undefined}
      >
        <StudioMessageContext.Provider value={messageContextValue}>
          <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-2.5 sm:px-3">
              <div className="flex min-w-0 items-center gap-2">
                <SidebarTrigger />
                <ResourceAvatar
                  avatar={application.avatar}
                  name={application.name}
                  fallbackIcon="layers"
                  size="xs"
                  data-testid="chat-header-app-avatar"
                />
                <h1 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  {application.name}
                </h1>
                {application.status !== 'published' && (
                  <StatusBadge status={application.status} className="shrink-0" />
                )}
              </div>
              <div className="flex shrink-0 items-center">
                <IconActionButton
                  variant="ghost"
                  aria-pressed={panelOpen}
                  tooltip={panelOpen ? '收起工作区' : '打开工作区'}
                  data-testid="toggle-workspace-btn"
                  className={panelOpen ? 'bg-[var(--accent)] text-[var(--foreground)]' : undefined}
                  onClick={() => setPanelOpen((prev) => !prev)}
                  icon={
                    panelOpen ? (
                      <PanelRightClose className="h-4 w-4" />
                    ) : (
                      <PanelRight className="h-4 w-4" />
                    )
                  }
                />
              </div>
            </div>

            <ConnectionStatusBanner
              state={effectiveConnectionState}
              detail={stream.error?.message}
              onReconnect={handleReconnectAll}
            />

            <ChatSlotContext.Provider
              value={{
                application,
                activeConvId,
                configuredSuggestions,
                latestSuggestedFollowups,
                isReadOnlyApp: chat.isReadOnlyApp,
                readOnlyNotice,
                sending: chat.sending,
                isMainAgentStreaming: chat.isMainAgentStreaming,
                isRunActive,
                cancelling,
                isCancellingState: liveSnapshot?.status === 'cancelling',
                models: chat.availableModels,
                modelOptions: chat.modelOptions,
                onModelOptionsChange: chat.onModelOptionsChange,
                onSendPlainMessage: (prompt) => void chat.sendPlainMessage(prompt),
                onCancelWorkflowRun: () => void handleCancelRun(),
                onRegisterRestoreDraft: chat.registerRestoreDraft,
                onRegisterQuoteAction: chat.registerQuoteAction,
              }}
            >
              <div className="relative flex min-h-0 flex-1 flex-col">
                <MessageSelectionToolbar />
                <StudioThread
                  components={{
                    Welcome: ApplicationWelcome,
                    UserMessage: StudioUserMessage,
                    AssistantMessage: StudioAssistantMessage,
                    ComposerExtra: ComposerModelExtra,
                  }}
                />
              </div>
            </ChatSlotContext.Provider>
          </div>
        </StudioMessageContext.Provider>
      </div>

      {panelOpen && !maximized && !isNarrowViewport && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整工作区宽度"
          onPointerDown={startPanelResize}
          className="relative z-10 flex w-px shrink-0 cursor-col-resize items-center justify-center bg-[var(--border)] transition-colors hover:bg-[var(--primary)]/50"
        >
          <div className="z-10 flex h-6 w-3 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--card)]">
            <GripVertical className="h-3 w-3 text-[var(--muted-foreground)]" />
          </div>
        </div>
      )}

      <div
        ref={overlayRef}
        role={sideOverlayVisible ? 'region' : undefined}
        aria-label={sideOverlayVisible ? '侧边工作区' : undefined}
        tabIndex={sideOverlayVisible ? -1 : undefined}
        style={
          isNarrowViewport
            ? undefined
            : {
                width: !panelOpen ? '0%' : sideOverlayVisible ? '100%' : `${panelWidthPct}%`,
              }
        }
        inert={!panelOpen || undefined}
        aria-hidden={!panelOpen || undefined}
        className={cn(
          'flex min-h-0 shrink-0 flex-col overflow-hidden outline-none',
          isNarrowViewport
            ? panelOpen
              ? 'fixed inset-0 z-40 h-dvh w-full bg-[var(--card)] pt-safe pb-safe'
              : 'pointer-events-none invisible fixed inset-0 z-40 h-dvh w-full opacity-0'
            : 'relative h-full',
          !panelOpen && !isNarrowViewport && 'pointer-events-none invisible opacity-0',
          !isDraggingPanel &&
            'transition-[width,opacity,visibility] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
        )}
      >
        {hasOpenedPanel ? sideWorkspace : null}
      </div>

      <Dialog
        open={Boolean(chat.pendingExecuteFollowup)}
        onOpenChange={(open) => {
          if (!open) chat.setPendingExecuteFollowup(null);
        }}
      >
        <DialogContent className="max-w-md">
          <div data-testid="execute-followup-dialog" className="space-y-3">
            <DialogHeader>
              <DialogTitle>确认执行该推荐追问？</DialogTitle>
              <DialogDescription>
                该追问可能启动新的业务流程并产生业务副作用，只有在你明确确认后才会发送。
              </DialogDescription>
            </DialogHeader>
            {chat.pendingExecuteFollowup && (
              <div className="space-y-3 text-xs">
                <div className="rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-2.5 text-[var(--foreground)]">
                  {chat.pendingExecuteFollowup.prompt}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="cancel-execute-followup-btn"
                    onClick={() => chat.setPendingExecuteFollowup(null)}
                  >
                    取消
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="confirm-execute-followup-btn"
                    onClick={chat.handleConfirmExecuteFollowup}
                  >
                    确认发送
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
