import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useAuiState,
  useExternalStoreRuntime,
} from '@assistant-ui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, FolderOpen, GitBranch, Square } from 'lucide-react';
import { toast } from 'sonner';
import type {
  ApplicationDto,
  ArtifactRefDto,
  AttachmentRefDto,
  MessageDto,
} from '@studio/contracts';
import { AttachmentChips } from '@/components/blocks/ai-elements/AttachmentChips';
import { PromptInput } from '@/components/blocks/ai-elements/PromptInput';
import { EmptyState } from '@/components/composite/EmptyState';
import { Button } from '@/components/ui/button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useRunStream } from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { useRuntimeStore } from '@/stores/runtime-store';
import { AgentReportCard } from './AgentReportCard';
import {
  FIXED_WORKSPACE_TABS,
  TabbedSideWorkspace,
  type WorkspaceTab,
} from './TabbedSideWorkspace';

const PANEL_WIDTH_STORAGE_KEY = 'studio.workspace.panelSize';

function readSavedPanelPercent(): number {
  if (typeof window === 'undefined') return 42;
  const raw = Number(window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY));
  if (Number.isFinite(raw) && raw >= 28 && raw <= 68) return raw;
  return 42;
}

export interface ConversationWorkspaceProps {
  application: ApplicationDto;
  initialConversationId?: string;
  onConversationChange?: (conversationId: string) => void;
}

/**
 * 基于 @assistant-ui/react ExternalStoreRuntime + Message Parts 投影的多轮对话工作台：
 * - 复用 ThreadPrimitive.Viewport / Messages / ScrollToBottom 取代自研滚动容器
 * - 支持真实任务取消（POST /api/runs/:runId/cancel）与多标签侧边工作区双向联动
 */
export function ConversationWorkspace({
  application,
  initialConversationId,
  onConversationChange,
}: ConversationWorkspaceProps) {
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | null>(
    initialConversationId ?? null,
  );
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [tabs, setTabs] = useState<WorkspaceTab[]>(FIXED_WORKSPACE_TABS);
  const [activeTabId, setActiveTabId] = useState<string>('topology');
  const [panelSizePercent] = useState<number>(readSavedPanelPercent);

  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentRefDto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const liveSnapshot = useRuntimeStore((s) => s.snapshot);
  const stream = useRunStream(activeRunId);

  const isRunActive = Boolean(
    activeRunId &&
      (!liveSnapshot ||
        liveSnapshot.runId !== activeRunId ||
        liveSnapshot.status === 'pending' ||
        liveSnapshot.status === 'running' ||
        liveSnapshot.status === 'waiting_human'),
  );

  const defaultSuggestions = [
    `请使用「${application.name}」执行一次标准业务任务`,
    '请基于我上传的附件说明，完成任务分析与结果汇总',
  ];

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
    }
  }, [initialConversationId]);

  const conversationsQuery = useQuery({
    queryKey: ['conversations', application.id],
    queryFn: () => studioApi.listConversations(application.id),
  });

  const conversationList = conversationsQuery.data?.conversations ?? [];

  useEffect(() => {
    if (!activeConvId && conversationList[0]) {
      setActiveConvId(conversationList[0].id);
    }
  }, [activeConvId, conversationList]);

  const detailQuery = useQuery({
    queryKey: ['conversation', activeConvId],
    queryFn: () => studioApi.getConversation(activeConvId!),
    enabled: Boolean(activeConvId),
  });

  const messages = detailQuery.data?.messages ?? [];
  const conversationAttachments = detailQuery.data?.attachments ?? [];

  useEffect(() => {
    const latestWithRun = [...messages].reverse().find((m) => m.runId);
    setActiveRunId(latestWithRun?.runId ?? null);
  }, [activeConvId, messages.length]);

  useEffect(() => {
    setTabs(FIXED_WORKSPACE_TABS);
    setActiveTabId('topology');
    setSelectedNodeId(null);
  }, [activeConvId, setSelectedNodeId]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks', activeRunId],
    queryFn: () => studioApi.listHumanTasks(activeRunId!),
    enabled: Boolean(activeRunId),
    refetchInterval: activeRunId ? 2500 : false,
  });

  const ensureConversationId = useCallback(
    async (titleHint?: string): Promise<string> => {
      if (activeConvId) return activeConvId;
      const created = await studioApi.createConversation(application.id, {
        title: titleHint ? titleHint.slice(0, 40) : '新对话',
      });
      setActiveConvId(created.id);
      onConversationChange?.(created.id);
      await queryClient.invalidateQueries({ queryKey: ['conversations', application.id] });
      return created.id;
    },
    [activeConvId, application.id, onConversationChange, queryClient],
  );

  async function handleUploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    try {
      const convId = await ensureConversationId(list[0]?.name);
      const uploaded: AttachmentRefDto[] = [];
      for (const file of list) {
        const contentText = await file.text();
        const att = await studioApi.uploadAttachment(convId, {
          name: file.name,
          mimeType: file.type || 'text/plain',
          contentText,
        });
        uploaded.push(att);
      }
      setPendingAttachments((prev) => [...prev, ...uploaded]);
      await queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
      toast.success(`已上传 ${uploaded.length} 个附件`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '附件上传失败');
    } finally {
      setUploading(false);
    }
  }

  const sendTextMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (!trimmed || sending || uploading) return;
      setSending(true);
      try {
        const targetConvId = await ensureConversationId(trimmed);
        const attachmentIds = pendingAttachments.map((a) => a.id);
        const res = await studioApi.sendMessage(targetConvId, {
          content: trimmed,
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        });
        setDraft('');
        setPendingAttachments([]);
        setActiveRunId(res.run.runId);
        setPanelOpen(true);
        setActiveTabId('topology');
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['conversation', targetConvId] }),
          queryClient.invalidateQueries({ queryKey: ['conversations', application.id] }),
        ]);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '发送消息失败');
      } finally {
        setSending(false);
      }
    },
    [
      application.id,
      ensureConversationId,
      pendingAttachments,
      queryClient,
      sending,
      uploading,
    ],
  );

  const handleCancelRun = useCallback(async () => {
    if (!activeRunId || cancelling) return;
    setCancelling(true);
    try {
      await studioApi.cancelRun(activeRunId);
      toast.success('已取消当前执行任务');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '取消任务失败');
    } finally {
      setCancelling(false);
    }
  }, [activeRunId, cancelling]);

  const runtime = useExternalStoreRuntime<MessageDto>({
    isRunning: sending || isRunActive,
    messages,
    convertMessage: (m) => ({
      id: m.id,
      role: m.role === 'user' ? 'user' : 'assistant',
      content: [{ type: 'text', text: m.content || ' ' }],
      createdAt: new Date(m.createdAt),
    }),
    onNew: async (append) => {
      const text = append.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
      await sendTextMessage(text);
    },
    onCancel: handleCancelRun,
  });

  async function handleResolveHumanTask(
    taskId: string,
    response: Record<string, unknown>,
  ) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交');
    await queryClient.invalidateQueries({ queryKey: ['human-tasks', activeRunId] });
  }

  function upsertAndFocusTab(newTab: WorkspaceTab) {
    setTabs((prev) => (prev.some((t) => t.id === newTab.id) ? prev : [...prev, newTab]));
    setActiveTabId(newTab.id);
    setPanelOpen(true);
  }

  function handleCloseTab(tabId: string) {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1]?.id ?? 'topology');
      }
      return next;
    });
  }

  function handleOpenNodeTab(nodeId: string, runId?: string, label?: string) {
    const targetRunId = runId ?? activeRunId ?? 'current';
    if (runId) setActiveRunId(runId);
    setSelectedNodeId(nodeId);
    upsertAndFocusTab({
      id: `node:${targetRunId}:${nodeId}`,
      kind: 'node',
      nodeId,
      runId: targetRunId,
      title: label ?? nodeId,
      closable: true,
    });
  }

  function handleOpenArtifactTab(artifact: ArtifactRefDto, runId?: string) {
    if (runId) setActiveRunId(runId);
    upsertAndFocusTab({
      id: `artifact:${artifact.artifactId}`,
      kind: 'artifact',
      artifactId: artifact.artifactId,
      title: artifact.name,
      closable: true,
    });
  }

  function handleOpenAttachmentTab(att: AttachmentRefDto) {
    upsertAndFocusTab({
      id: `attachment:${att.id}`,
      kind: 'attachment',
      attachmentId: att.id,
      title: att.name,
      closable: true,
    });
  }

  function handleOpenTopology(runId: string) {
    setActiveRunId(runId);
    setActiveTabId('topology');
    setPanelOpen(true);
  }

  const messageById = useMemo(
    () => new Map(messages.map((m) => [m.id, m])),
    [messages],
  );

  function UserMessageRow() {
    const msgId = useAuiState((s) => s.message.id);
    const msg = messageById.get(msgId);
    if (!msg) return null;
    return (
      <div className="flex flex-col items-end gap-1.5">
        <div className="max-w-[78%] rounded-2xl bg-[var(--muted)] px-4 py-2.5 text-sm text-[var(--foreground)]">
          {msg.content}
        </div>
        {msg.attachments.length > 0 && (
          <AttachmentChips
            items={msg.attachments}
            testIdPrefix="msg-attachment"
            onSelect={(item) => {
              const found = msg.attachments.find((a) => a.id === item.id);
              if (found) handleOpenAttachmentTab(found);
            }}
          />
        )}
      </div>
    );
  }

  function AssistantMessageRow() {
    const msgId = useAuiState((s) => s.message.id);
    const msg = messageById.get(msgId);
    if (!msg) return null;
    return (
      <div className="max-w-[94%]">
        <AgentReportCard
          messageId={msg.id}
          runId={msg.runId}
          dsl={msg.runId === activeRunId ? stream.dsl : null}
          fallbackContent={msg.content}
          isActiveRun={Boolean(msg.runId && msg.runId === activeRunId)}
          selectedNodeId={selectedNodeId}
          pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
          onSelectNode={(nodeId, rId, label) => handleOpenNodeTab(nodeId, rId, label)}
          onSelectArtifact={(art, rId) => handleOpenArtifactTab(art, rId)}
          onOpenTopology={handleOpenTopology}
          onResolveHumanTask={handleResolveHumanTask}
        />
      </div>
    );
  }

  const chatPane = (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border)] px-3">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger />
            <h1 className="truncate text-sm font-semibold text-[var(--foreground)]">
              {application.name}
            </h1>
          </div>
          <div className="flex items-center gap-1.5">
            {isRunActive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cancelling}
                data-testid="cancel-run-btn"
                onClick={() => void handleCancelRun()}
                className="h-7 gap-1 text-xs text-[var(--destructive)]"
              >
                <Square className="h-3 w-3" />
                停止执行
              </Button>
            )}
            <Button
              type="button"
              variant={panelOpen && activeTabId === 'files' ? 'default' : 'outline'}
              size="sm"
              data-testid="toggle-files-btn"
              onClick={() => {
                if (panelOpen && activeTabId === 'files') {
                  setPanelOpen(false);
                } else {
                  setActiveTabId('files');
                  setPanelOpen(true);
                }
              }}
              className="h-7 gap-1.5 text-xs"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              产物与附件
            </Button>
            <Button
              type="button"
              variant={panelOpen && activeTabId === 'topology' ? 'default' : 'outline'}
              size="sm"
              data-testid="toggle-topology-btn"
              onClick={() => {
                if (panelOpen && activeTabId === 'topology') {
                  setPanelOpen(false);
                } else {
                  setActiveTabId('topology');
                  setPanelOpen(true);
                }
              }}
              className="h-7 gap-1.5 text-xs"
            >
              <GitBranch className="h-3.5 w-3.5" />
              {panelOpen ? '工作区' : '执行拓扑'}
            </Button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <ThreadPrimitive.Viewport className="h-full overflow-y-auto px-4 py-5">
            <div className="mx-auto flex w-full max-w-3xl flex-col space-y-6">
              {messages.length === 0 ? (
                <div className="flex items-center justify-center py-16">
                  <EmptyState
                    title={`开始使用 ${application.name}`}
                    description={
                      application.description ||
                      '输入您的业务需求或上传任务文件，多智能体团队将协同处理并实时汇报进度。'
                    }
                  />
                </div>
              ) : (
                <ThreadPrimitive.Messages
                  components={{
                    UserMessage: UserMessageRow,
                    AssistantMessage: AssistantMessageRow,
                  }}
                />
              )}
            </div>
          </ThreadPrimitive.Viewport>

          <ThreadPrimitive.ScrollToBottom asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="回到底部"
              className="absolute bottom-3 left-1/2 h-8 w-8 -translate-x-1/2 rounded-full bg-[var(--card)] shadow-sm disabled:hidden"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
          </ThreadPrimitive.ScrollToBottom>
        </div>

        <PromptInput
          value={draft}
          onChange={setDraft}
          onSend={() => void sendTextMessage(draft)}
          sending={sending}
          attachments={pendingAttachments}
          uploading={uploading}
          onUploadFiles={(files) => void handleUploadFiles(files)}
          onRemoveAttachment={(id) =>
            setPendingAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          suggestions={messages.length === 0 ? defaultSuggestions : []}
          onPickSuggestion={(text) => setDraft(text)}
        />
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );

  const sideWorkspace = (
    <TabbedSideWorkspace
      conversationId={activeConvId}
      runId={activeRunId}
      dsl={stream.dsl}
      connectionState={stream.connectionState}
      streamError={stream.error}
      onRetryStream={stream.retry}
      attachments={conversationAttachments}
      tabs={tabs}
      activeTabId={activeTabId}
      maximized={maximized}
      onSelectTab={setActiveTabId}
      onCloseTab={handleCloseTab}
      onOpenNodeTab={(nodeId, label) => handleOpenNodeTab(nodeId, undefined, label)}
      onOpenArtifactTab={(art) => handleOpenArtifactTab(art)}
      onOpenAttachmentTab={handleOpenAttachmentTab}
      onToggleMaximize={() => setMaximized((m) => !m)}
      onClose={() => {
        setMaximized(false);
        setPanelOpen(false);
      }}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-[var(--background)]">
      {!panelOpen ? (
        chatPane
      ) : maximized ? (
        <div className="flex min-h-0 flex-1 flex-col">{sideWorkspace}</div>
      ) : (
        <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
          <ResizablePanel defaultSize={`${100 - panelSizePercent}%`} minSize="32%">
            {chatPane}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel
            defaultSize={`${panelSizePercent}%`}
            minSize="28%"
            maxSize="68%"
            onResize={(size) => {
              const pct = typeof size === 'number' ? size : size.asPercentage;
              if (Number.isFinite(pct) && pct >= 28 && pct <= 68) {
                window.localStorage.setItem(
                  PANEL_WIDTH_STORAGE_KEY,
                  String(Math.round(pct)),
                );
              }
            }}
          >
            {sideWorkspace}
          </ResizablePanel>
        </ResizablePanelGroup>
      )}
    </div>
  );
}
