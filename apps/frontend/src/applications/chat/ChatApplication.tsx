import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { PanelRight, PanelRightClose } from 'lucide-react';
import { usePanelRef } from 'react-resizable-panels';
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
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import {
  readSavedPanelPercent,
  savePanelPercent,
} from '@/features/conversation/conversation-helpers';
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
import { StudioOfficialThread } from './upstream/StudioOfficialThread';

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
    hasOpenedPanel,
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
      '请介绍你的能力与可处理的任务范围',
      '请使用「' + application.name + '」开始一次任务',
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
  const chatPanelRef = usePanelRef();
  const workspacePanelRef = usePanelRef();
  const savedPanelPercentRef = useRef<number | null>(null);
  if (savedPanelPercentRef.current === null) {
    savedPanelPercentRef.current = readSavedPanelPercent();
  }

  // 桌面端工作区分栏由 react-resizable-panels 统一管理；关闭/最大化/还原通过官方 Panel collapse/expand 切换，
  // 保留面板内部状态与用户上次拖拽宽度，同时由聊天面板 minSize=32% 约束手动拖拽范围。
  useEffect(() => {
    if (isNarrowViewport) return;
    const chatPanel = chatPanelRef.current;
    const workspacePanel = workspacePanelRef.current;
    if (!chatPanel || !workspacePanel) return;
    if (!panelOpen) {
      chatPanel.expand();
      workspacePanel.collapse();
    } else if (maximized) {
      workspacePanel.expand();
      chatPanel.collapse();
    } else {
      chatPanel.expand();
      workspacePanel.expand();
    }
  }, [chatPanelRef, workspacePanelRef, isNarrowViewport, maximized, panelOpen]);

  useEffect(() => {
    if (isNarrowViewport) return; // 移动端 Sheet 由 Radix Dialog 负责焦点陷阱与归还
    if (sideOverlayVisible) {
      overlayReturnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      overlayRef.current?.focus();
    } else if (overlayReturnFocusRef.current) {
      if (overlayReturnFocusRef.current.isConnected) overlayReturnFocusRef.current.focus();
      overlayReturnFocusRef.current = null;
    }
  }, [sideOverlayVisible, isNarrowViewport]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (isNarrowViewport && panelOpen) return; // 移动端 Sheet 自行处理 Escape 关闭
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
  }, [maximized, setMaximized, chat, isNarrowViewport, panelOpen]);

  const chatPane = (
    <div
      className={cn(
        'flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
        sideOverlayVisible && 'pointer-events-none invisible opacity-0',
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
              <StudioOfficialThread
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
  );

  const workspacePane = (
    <div
      ref={overlayRef}
      role={sideOverlayVisible && !isNarrowViewport ? 'region' : undefined}
      aria-label={sideOverlayVisible && !isNarrowViewport ? '侧边工作区' : undefined}
      tabIndex={sideOverlayVisible && !isNarrowViewport ? -1 : undefined}
      inert={!panelOpen || undefined}
      aria-hidden={!panelOpen || undefined}
      className={cn(
        'flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none',
        !panelOpen && 'pointer-events-none invisible opacity-0',
      )}
    >
      {hasOpenedPanel ? sideWorkspace : null}
    </div>
  );

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[var(--background)]">
      {isNarrowViewport ? (
        <>
          {chatPane}
          <Sheet
            open={panelOpen}
            onOpenChange={(open) => {
              if (!open) {
                setMaximized(false);
                setPanelOpen(false);
              }
            }}
          >
            <SheetContent
              showCloseButton={false}
              aria-label="侧边工作区"
              className="w-full max-w-none border-l-0 p-0"
            >
              <SheetTitle className="sr-only">侧边工作区</SheetTitle>
              <SheetDescription className="sr-only">
                查看执行拓扑、产物与人工任务
              </SheetDescription>
              {workspacePane}
            </SheetContent>
          </Sheet>
        </>
      ) : (
        <ResizablePanelGroup
          orientation="horizontal"
          defaultLayout={{
            chat: 100 - (savedPanelPercentRef.current ?? 42),
            workspace: savedPanelPercentRef.current ?? 42,
          }}
          onLayoutChanged={(layout, meta) => {
            if (!meta.isUserInteraction || !panelOpen || maximized) return;
            const requested = meta.requestedLayout ?? layout;
            const workspacePct = requested.workspace;
            if (typeof workspacePct !== 'number') return;
            savedPanelPercentRef.current = savePanelPercent(workspacePct);
          }}
          className="min-h-0 flex-1"
        >
          <ResizablePanel
            key="chat-panel"
            id="chat"
            panelRef={chatPanelRef}
            defaultSize={`${100 - (savedPanelPercentRef.current ?? 42)}%`}
            collapsible
            collapsedSize="0%"
            minSize="32%"
            maxSize="100%"
            className={cn(sideOverlayVisible && 'pointer-events-none invisible opacity-0')}
          >
            {chatPane}
          </ResizablePanel>
          {panelOpen && !maximized && (
            <ResizableHandle key="workspace-handle" withHandle aria-label="调整工作区宽度" />
          )}
          <ResizablePanel
            key="workspace-panel"
            id="workspace"
            panelRef={workspacePanelRef}
            defaultSize={`${savedPanelPercentRef.current ?? 42}%`}
            collapsible
            collapsedSize="0%"
            minSize="28%"
            maxSize="100%"
            className={cn(
              'flex min-h-0 flex-col overflow-hidden',
              !panelOpen && 'pointer-events-none invisible opacity-0',
            )}
          >
            {workspacePane}
          </ResizablePanel>
        </ResizablePanelGroup>
      )}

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
