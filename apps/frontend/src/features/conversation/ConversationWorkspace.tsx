import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  AttachmentPrimitive,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
  useExternalStoreRuntime,
  type AttachmentAdapter,
  type CompleteAttachment,
  type DataMessagePartProps,
  type PendingAttachment,
} from '@assistant-ui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  Copy,
  FileText,
  FolderOpen,
  GitBranch,
  Paperclip,
  Send,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ApplicationDto,
  ArtifactRefDto,
  AttachmentRefDto,
  MessageDto,
} from '@studio/contracts';
import { AttachmentChips } from '@/components/blocks/ai-elements/AttachmentChips';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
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
const SUPPORTED_EXTENSIONS = /\.(md|txt|json|csv|tsv|xml|yaml|yml|log)$/i;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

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

function ComposerAttachmentItem({ attachmentId }: { attachmentId: string }) {
  return (
    <AttachmentPrimitive.Root asChild>
      <div
        data-testid={`composer-attachment-${attachmentId}`}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--muted)]/50 px-2 py-1 text-xs text-[var(--foreground)]"
      >
        <FileText className="h-3 w-3 shrink-0 text-[var(--primary)]" />
        <span className="max-w-[160px] truncate">
          <AttachmentPrimitive.Name />
        </span>
        <AttachmentPrimitive.Remove
          aria-label="移除附件"
          className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--background)] hover:text-[var(--foreground)]"
        >
          <X className="h-3 w-3" />
        </AttachmentPrimitive.Remove>
      </div>
    </AttachmentPrimitive.Root>
  );
}

function ComposerDock({
  showSuggestions,
  suggestions,
  sending,
}: {
  showSuggestions: boolean;
  suggestions: string[];
  sending: boolean;
}) {
  const aui = useAui();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerText = useAuiState((s) => s.composer.text);
  const canSend = composerText.trim().length > 0 && !sending;

  return (
    <div className="border-t border-[var(--border)] bg-[var(--background)] px-4 py-3">
      <div className="mx-auto w-full max-w-3xl space-y-2">
        {showSuggestions && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => aui.composer().setText(s)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)] transition-colors hover:border-[var(--primary)]/50 hover:text-[var(--foreground)]"
              >
                <Sparkles className="h-3 w-3 text-[var(--primary)]" />
                {s}
              </button>
            ))}
          </div>
        )}

        <ComposerPrimitive.Root className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5 shadow-xs transition-colors">
          <ComposerPrimitive.AttachmentDropzone className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              <ComposerPrimitive.Attachments>
                {({ attachment }) => (
                  <ComposerAttachmentItem key={attachment.id} attachmentId={attachment.id} />
                )}
              </ComposerPrimitive.Attachments>
            </div>

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                data-testid="chat-file-input"
                accept=".md,.txt,.json,.csv,.tsv,.xml,.yaml,.yml,.log"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  void (async () => {
                    for (const file of files) {
                      await aui.composer().addAttachment(file);
                    }
                  })();
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={sending}
                onClick={() => fileInputRef.current?.click()}
                aria-label="上传附件"
                className="h-8 w-8 shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                <Paperclip className="h-4 w-4" />
              </Button>

              <ComposerPrimitive.Input
                data-testid="chat-input"
                rows={1}
                placeholder="输入业务任务指令，可拖拽或点击回形针上传文件（Enter 发送，Shift+Enter 换行）..."
                className="min-h-[36px] max-h-36 flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
              />

              <ComposerPrimitive.Send asChild>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!canSend}
                  data-testid="chat-send-btn"
                  className="h-8 shrink-0 gap-1 rounded-xl px-3"
                >
                  <Send className="h-3.5 w-3.5" />
                  发送
                </Button>
              </ComposerPrimitive.Send>
            </div>
          </ComposerPrimitive.AttachmentDropzone>
        </ComposerPrimitive.Root>
      </div>
    </div>
  );
}

/**
 * 基于 @assistant-ui/react 完整原语的多轮对话工作台：
 * - 复用 ThreadPrimitive、ComposerPrimitive、AttachmentPrimitive、ActionBarPrimitive、MessagePrimitive.Parts
 * - 领域能力聚焦于：ExecutionEvent 时间线投影、Chat<->Graph 双向联动、Workflow Output 业务结果呈现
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

  const [sending, setSending] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const focusExecutionTarget = useRuntimeStore((s) => s.focusExecutionTarget);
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

  const attachmentAdapter = useMemo<AttachmentAdapter>(
    () => ({
      accept: '.md,.txt,.json,.csv,.tsv,.xml,.yaml,.yml,.log,text/*,application/json',
      async add({ file }): Promise<PendingAttachment> {
        if (!SUPPORTED_EXTENSIONS.test(file.name)) {
          const msg = `暂不支持二进制或非文本格式「${file.name}」，请上传 .md/.txt/.json/.csv/.yaml 文件`;
          toast.error(msg);
          throw new Error(msg);
        }
        if (file.size > MAX_ATTACHMENT_BYTES) {
          const msg = `文件「${file.name}」超过 2MB 限制`;
          toast.error(msg);
          throw new Error(msg);
        }
        return {
          id: `pending_${crypto.randomUUID().slice(0, 8)}`,
          type: 'document',
          name: file.name,
          contentType: file.type || 'text/plain',
          file,
          status: { type: 'requires-action', reason: 'composer-send' },
        };
      },
      async send(attachment): Promise<CompleteAttachment> {
        const convId = await ensureConversationId(attachment.name);
        const contentText = await attachment.file.text();
        const uploaded = await studioApi.uploadAttachment(convId, {
          name: attachment.name,
          mimeType: attachment.contentType || 'text/plain',
          contentText,
        });
        return {
          ...attachment,
          id: uploaded.id,
          status: { type: 'complete' },
          content: [{ type: 'text', text: uploaded.id }],
        };
      },
      async remove() {
        // Local composer attachment removal before send requires no server call
      },
    }),
    [ensureConversationId],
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
    adapters: {
      attachments: attachmentAdapter,
    },
    convertMessage: (m) => ({
      id: m.id,
      role: m.role === 'user' ? 'user' : 'assistant',
      content:
        m.role === 'user' || !m.runId
          ? [{ type: 'text', text: m.content || ' ' }]
          : [
              { type: 'text', text: m.content || ' ' },
              {
                type: 'data',
                name: 'workflow_report',
                data: {
                  runId: m.runId,
                  messageId: m.id,
                  fallbackContent: m.content,
                },
              },
            ],
      createdAt: new Date(m.createdAt),
    }),
    onNew: async (append) => {
      const text = append.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!text || sending) return;
      setSending(true);
      try {
        const targetConvId = await ensureConversationId(text);
        const attachmentIds = (append.attachments ?? [])
          .map((att) => att.id)
          .filter(Boolean);
        const res = await studioApi.sendMessage(targetConvId, {
          content: text,
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        });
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

  function handleFocusNodeFromChat(nodeId: string, runId: string, attempt?: number) {
    setActiveRunId(runId);
    focusExecutionTarget(runId, { kind: 'node', id: nodeId, attempt });
    setActiveTabId('topology');
    setPanelOpen(true);
  }

  function handleFocusEdgeFromChat(edgeId: string, runId: string) {
    setActiveRunId(runId);
    focusExecutionTarget(runId, { kind: 'edge', id: edgeId });
    setActiveTabId('topology');
    setPanelOpen(true);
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
      <MessagePrimitive.Root className="flex flex-col items-end gap-1.5">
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
      </MessagePrimitive.Root>
    );
  }

  function WorkflowReportDataPart({
    data,
  }: DataMessagePartProps<{ runId: string; messageId: string; fallbackContent: string }>) {
    return (
      <AgentReportCard
        messageId={data.messageId}
        runId={data.runId}
        dsl={data.runId === activeRunId ? stream.dsl : null}
        fallbackContent={data.fallbackContent}
        isActiveRun={data.runId === activeRunId}
        pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
        actionBarSlot={
          <ActionBarPrimitive.Root className="flex items-center gap-1">
            <ActionBarPrimitive.Copy asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)]"
              >
                <Copy className="h-3.5 w-3.5" />
                复制
              </Button>
            </ActionBarPrimitive.Copy>
          </ActionBarPrimitive.Root>
        }
        onFocusNode={handleFocusNodeFromChat}
        onInspectNode={(nodeId, rId, label) => handleOpenNodeTab(nodeId, rId, label)}
        onFocusEdge={handleFocusEdgeFromChat}
        onSelectArtifact={(art, rId) => handleOpenArtifactTab(art, rId)}
        onOpenTopology={handleOpenTopology}
        onResolveHumanTask={handleResolveHumanTask}
      />
    );
  }

  function AssistantMessageRow() {
    const msgId = useAuiState((s) => s.message.id);
    const msg = messageById.get(msgId);
    if (!msg) return null;
    return (
      <MessagePrimitive.Root className="max-w-[94%]">
        <MessagePrimitive.Parts
          components={{
            Text: ({ text }) =>
              msg.runId ? null : (
                <div className="py-1">
                  <MarkdownContent content={text} />
                </div>
              ),
            data: {
              by_name: {
                workflow_report: WorkflowReportDataPart,
              },
            },
          }}
        />
      </MessagePrimitive.Root>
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

        <ComposerDock
          showSuggestions={messages.length === 0}
          suggestions={defaultSuggestions}
          sending={sending}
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
