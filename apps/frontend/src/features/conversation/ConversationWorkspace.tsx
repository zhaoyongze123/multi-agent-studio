import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  Check,
  Copy,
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
  HumanTaskDto,
  MessageDto,
  RunSnapshot,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { AttachmentChips } from '@/components/blocks/ai-elements/AttachmentChips';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { renderAttachmentIcon } from '@/components/composite/AttachmentItem';
import { EmptyState } from '@/components/composite/EmptyState';
import { Button } from '@/components/ui/button';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useRunStream } from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { formatFullTimestamp, formatMessageTime } from '@/lib/format-time';
import { useRuntimeStore } from '@/stores/runtime-store';
import { AgentReportCard, extractBusinessCopyText } from './AgentReportCard';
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
  const attName = useAuiState((s) => s.attachment?.name ?? '附件');
  return (
    <AttachmentPrimitive.Root asChild>
      <div
        data-testid={`composer-attachment-${attachmentId}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-1 text-xs text-[var(--foreground)]"
      >
        {renderAttachmentIcon(attName, undefined, 'h-3 w-3')}
        <span className="max-w-[160px] truncate font-medium" title={attName}>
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

interface ConversationWorkspaceContextValue {
  applicationName: string;
  messageById: Map<string, MessageDto>;
  activeRunId: string | null;
  streamDsl: WorkflowDSL | null;
  pendingHumanTasks: HumanTaskDto[];
  onFocusNode: (nodeId: string, runId: string, attempt?: number, invocationId?: string) => void;
  onInspectNode: (
    nodeId: string,
    runId: string,
    label?: string,
    attempt?: number,
    invocationId?: string,
  ) => void;
  onFocusEdge: (edgeId: string, runId: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  onOpenAttachmentTab: (attachment: AttachmentRefDto) => void;
}

const ConversationWorkspaceContext = createContext<ConversationWorkspaceContextValue | null>(null);

function MessageCopyButton() {
  const isCopied = useAuiState((s) => s.message.isCopied);
  return (
    <ActionBarPrimitive.Copy asChild>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        title={isCopied ? '已复制' : '复制内容'}
        data-testid="msg-copy-btn"
        className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      >
        {isCopied ? (
          <Check className="h-3.5 w-3.5 text-[var(--primary)]" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        {isCopied ? '已复制' : '复制'}
      </Button>
    </ActionBarPrimitive.Copy>
  );
}

function UserMessageRow() {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg || !ctx) return null;
  const timeLabel = formatMessageTime(msg.createdAt);
  const fullTime = formatFullTimestamp(msg.createdAt);

  return (
    <MessagePrimitive.Root className="group flex flex-col items-end gap-1.5">
      <div className="max-w-[78%] rounded-2xl bg-[var(--muted)] px-4 py-2.5 text-sm whitespace-pre-wrap text-[var(--foreground)]">
        {msg.content}
      </div>
      {msg.attachments.length > 0 && (
        <AttachmentChips
          items={msg.attachments}
          testIdPrefix="msg-attachment"
          onSelect={(item) => {
            const found = msg.attachments.find((a) => a.id === item.id);
            if (found) ctx.onOpenAttachmentTab(found);
          }}
        />
      )}
      <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
        {timeLabel && <span title={fullTime}>{timeLabel}</span>}
        <ActionBarPrimitive.Root className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <MessageCopyButton />
        </ActionBarPrimitive.Root>
      </div>
    </MessagePrimitive.Root>
  );
}

function WorkflowReportDataPart({
  data,
}: DataMessagePartProps<{ runId: string; messageId: string; fallbackContent: string }>) {
  const ctx = useContext(ConversationWorkspaceContext);
  if (!ctx) return null;
  const msg = ctx.messageById.get(data.messageId);
  return (
    <AgentReportCard
      applicationName={ctx.applicationName}
      messageId={data.messageId}
      runId={data.runId}
      dsl={data.runId === ctx.activeRunId ? ctx.streamDsl : null}
      fallbackContent={data.fallbackContent}
      createdAt={msg?.createdAt}
      isActiveRun={data.runId === ctx.activeRunId}
      pendingHumanTasks={ctx.pendingHumanTasks}
      actionBarSlot={
        <ActionBarPrimitive.Root className="flex items-center gap-1">
          <MessageCopyButton />
        </ActionBarPrimitive.Root>
      }
      onFocusNode={ctx.onFocusNode}
      onInspectNode={ctx.onInspectNode}
      onFocusEdge={ctx.onFocusEdge}
      onSelectArtifact={ctx.onSelectArtifact}
      onOpenTopology={ctx.onOpenTopology}
      onResolveHumanTask={ctx.onResolveHumanTask}
    />
  );
}

function AssistantTextPart({ text }: { text: string }) {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (msg?.runId) return null;
  return (
    <div className="space-y-1.5 py-1">
      <MarkdownContent content={text} />
      <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
        {msg?.createdAt && (
          <span title={formatFullTimestamp(msg.createdAt)}>{formatMessageTime(msg.createdAt)}</span>
        )}
        <ActionBarPrimitive.Root>
          <MessageCopyButton />
        </ActionBarPrimitive.Root>
      </div>
    </div>
  );
}

function AssistantMessageRow() {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg) return null;
  return (
    <MessagePrimitive.Root className="max-w-[94%]">
      <MessagePrimitive.Parts
        components={{
          Text: AssistantTextPart,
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

interface ComposerDraft {
  text: string;
  files: File[];
}

function ComposerDock({
  activeConvId,
  showSuggestions,
  suggestions,
  sending,
  isRunActive,
  cancelling,
  isCancellingState,
  onRegisterRestoreDraft,
}: {
  activeConvId: string | null;
  showSuggestions: boolean;
  suggestions: string[];
  sending: boolean;
  isRunActive: boolean;
  cancelling: boolean;
  isCancellingState: boolean;
  onRegisterRestoreDraft: (fn: (draft: ComposerDraft) => void) => void;
}) {
  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const composerAttachments = useAuiState((s) => s.composer.attachments);
  const canSend = composerText.trim().length > 0 && !sending && !isRunActive;
  const draftsByConvRef = useRef<Record<string, ComposerDraft>>({});
  const prevConvKeyRef = useRef<string>(activeConvId ?? '__new__');
  const latestDraftRef = useRef<ComposerDraft>({ text: composerText, files: [] });
  latestDraftRef.current = {
    text: composerText,
    files: composerAttachments.map((a) => a.file).filter((f): f is File => Boolean(f)),
  };

  useEffect(() => {
    onRegisterRestoreDraft((draft: ComposerDraft) => {
      aui.composer().setText(draft.text);
      for (const file of draft.files) {
        void aui
          .composer()
          .addAttachment(file)
          .catch(() => undefined);
      }
    });
  }, [aui, onRegisterRestoreDraft]);

  useEffect(() => {
    const nextKey = activeConvId ?? '__new__';
    const prevKey = prevConvKeyRef.current;
    if (prevKey !== nextKey) {
      draftsByConvRef.current[prevKey] = {
        text: latestDraftRef.current.text,
        files: [...latestDraftRef.current.files],
      };
      prevConvKeyRef.current = nextKey;
      const savedDraft = draftsByConvRef.current[nextKey] ?? { text: '', files: [] };
      if (savedDraft.text !== latestDraftRef.current.text) {
        aui.composer().setText(savedDraft.text);
      }
      void aui
        .composer()
        .clearAttachments()
        .then(async () => {
          for (const file of savedDraft.files) {
            await aui
              .composer()
              .addAttachment(file)
              .catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
  }, [activeConvId, aui]);

  const stopDisabled = cancelling || isCancellingState;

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

        <ComposerPrimitive.Root className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 shadow-xs transition-colors focus-within:border-[var(--primary)]/50">
          <ComposerPrimitive.AttachmentDropzone className="space-y-2">
            <div className="flex flex-wrap gap-1.5 empty:hidden">
              <ComposerPrimitive.Attachments>
                {({ attachment }) => (
                  <ComposerAttachmentItem key={attachment.id} attachmentId={attachment.id} />
                )}
              </ComposerPrimitive.Attachments>
            </div>

            <ComposerPrimitive.Input
              data-testid="chat-input"
              rows={2}
              placeholder="输入业务任务指令，可拖拽文件到此区域..."
              className="min-h-[44px] max-h-40 w-full resize-none border-0 bg-transparent px-0.5 py-1 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)]/60 pt-2">
              <div className="flex items-center gap-2">
                <ComposerPrimitive.AddAttachment asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={sending}
                    data-testid="chat-add-attachment-btn"
                    aria-label="上传附件"
                    title="上传附件"
                    className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    添加附件
                  </Button>
                </ComposerPrimitive.AddAttachment>
                <span className="hidden text-[11px] text-[var(--muted-foreground)] sm:inline">
                  Enter 发送 · Shift+Enter 换行
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <ThreadPrimitive.If running>
                  <ComposerPrimitive.Cancel asChild>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={stopDisabled}
                      data-testid="cancel-run-btn"
                      className="h-7 shrink-0 gap-1 rounded-lg px-2.5 text-xs"
                    >
                      <Square className="h-3 w-3" />
                      {stopDisabled ? '取消中...' : '停止'}
                    </Button>
                  </ComposerPrimitive.Cancel>
                </ThreadPrimitive.If>

                <ThreadPrimitive.If running={false}>
                  <ComposerPrimitive.Send asChild>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!canSend}
                      data-testid="chat-send-btn"
                      className="h-7 shrink-0 gap-1 rounded-lg px-3 text-xs"
                    >
                      <Send className="h-3 w-3" />
                      发送
                    </Button>
                  </ComposerPrimitive.Send>
                </ThreadPrimitive.If>
              </div>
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
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId ?? null);
  const [liveRunId, setLiveRunId] = useState<string | null>(null);
  const [inspectedRunId, setInspectedRunId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [tabs, setTabs] = useState<WorkspaceTab[]>(FIXED_WORKSPACE_TABS);
  const [activeTabId, setActiveTabId] = useState<string>('topology');
  const [panelSizePercent] = useState<number>(readSavedPanelPercent);

  const [sending, setSending] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
  );
  const sendingRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsNarrowViewport(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const composerRestoreRef = useRef<((draft: ComposerDraft) => void) | null>(null);
  const registerRestoreDraft = useCallback((fn: (draft: ComposerDraft) => void) => {
    composerRestoreRef.current = fn;
  }, []);

  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const focusExecutionTarget = useRuntimeStore((s) => s.focusExecutionTarget);
  const liveSnapshot = useRuntimeStore((s) => s.snapshot);
  const stream = useRunStream(liveRunId);

  const isRunActive = Boolean(
    liveRunId &&
    (!liveSnapshot ||
      liveSnapshot.runId !== liveRunId ||
      liveSnapshot.status === 'pending' ||
      liveSnapshot.status === 'running' ||
      liveSnapshot.status === 'waiting_human' ||
      liveSnapshot.status === 'cancelling'),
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
    const nextRunId = latestWithRun?.runId ?? null;
    setLiveRunId(nextRunId);
    setInspectedRunId(nextRunId);
  }, [activeConvId, messages.length]);

  useEffect(() => {
    setTabs(FIXED_WORKSPACE_TABS);
    setActiveTabId('topology');
    setSelectedNodeId(null);
  }, [activeConvId, setSelectedNodeId]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks', liveRunId],
    queryFn: () => studioApi.listHumanTasks(liveRunId!),
    enabled: Boolean(liveRunId),
    refetchInterval: liveRunId ? 2500 : false,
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
    if (!liveRunId || cancelling) return;
    setCancelling(true);
    try {
      await studioApi.cancelRun(liveRunId);
      toast.success('已取消当前执行任务');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '取消任务失败');
    } finally {
      setCancelling(false);
    }
  }, [liveRunId, cancelling]);

  const runtime = useExternalStoreRuntime<MessageDto>({
    isRunning: sending || isRunActive,
    messages,
    adapters: {
      attachments: attachmentAdapter,
    },
    convertMessage: (m) => {
      if (m.role === 'user' || !m.runId) {
        return {
          id: m.id,
          role: m.role === 'user' ? 'user' : 'assistant',
          content: [{ type: 'text', text: m.content || ' ' }],
          createdAt: new Date(m.createdAt),
        };
      }
      const cached = queryClient.getQueryData<{
        run?: { outputJson?: Record<string, unknown> | null };
        snapshot?: RunSnapshot | null;
        dsl?: WorkflowDSL | null;
      }>(['run-snapshot', m.runId]);
      const snap = liveSnapshot?.runId === m.runId ? liveSnapshot : (cached?.snapshot ?? null);
      const copyableText = extractBusinessCopyText(
        cached?.run?.outputJson,
        snap,
        m.content,
        cached?.dsl ?? stream.dsl,
      );
      return {
        id: m.id,
        role: 'assistant',
        content: [
          { type: 'text', text: copyableText || ' ' },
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
      };
    },
    onNew: async (append) => {
      const text = append.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!text || sendingRef.current || isRunActive) return;
      sendingRef.current = true;
      setSending(true);
      try {
        const targetConvId = await ensureConversationId(text);
        const attachmentIds = (append.attachments ?? []).map((att) => att.id).filter(Boolean);
        const res = await studioApi.sendMessage(targetConvId, {
          content: text,
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        });
        setLiveRunId(res.run.runId);
        setInspectedRunId(res.run.runId);
        setPanelOpen(true);
        setActiveTabId('topology');
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['conversation', targetConvId] }),
          queryClient.invalidateQueries({ queryKey: ['conversations', application.id] }),
        ]);
      } catch (err) {
        const failedFiles = (append.attachments ?? [])
          .map((att) => att.file)
          .filter((f): f is File => Boolean(f));
        composerRestoreRef.current?.({ text, files: failedFiles });
        toast.error(err instanceof Error ? err.message : '发送消息失败，已恢复输入内容');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    onCancel: handleCancelRun,
  });

  async function handleResolveHumanTask(taskId: string, response: Record<string, unknown>) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交');
    await queryClient.invalidateQueries({ queryKey: ['human-tasks', liveRunId] });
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

  function handleOpenNodeTab(
    nodeId: string,
    runId?: string,
    label?: string,
    attempt?: number,
    invocationId?: string,
  ) {
    const targetRunId = runId ?? inspectedRunId ?? liveRunId ?? 'current';
    if (targetRunId === liveRunId) {
      setSelectedNodeId(nodeId);
    }
    upsertAndFocusTab({
      id: `node:${targetRunId}:${nodeId}:${invocationId ?? attempt ?? 'all'}`,
      attempt,
      invocationId,
      kind: 'node',
      nodeId,
      runId: targetRunId,
      title: label ?? nodeId,
      closable: true,
    });
  }

  function handleFocusNodeFromChat(
    nodeId: string,
    runId: string,
    attempt?: number,
    invocationId?: string,
  ) {
    setInspectedRunId(runId);
    focusExecutionTarget(
      runId,
      invocationId
        ? { kind: 'activity', id: invocationId, nodeId, attempt }
        : { kind: 'node', id: nodeId, attempt },
    );
    setActiveTabId('topology');
    setPanelOpen(true);
  }

  function handleFocusEdgeFromChat(edgeId: string, runId: string) {
    setInspectedRunId(runId);
    focusExecutionTarget(runId, { kind: 'edge', id: edgeId });
    setActiveTabId('topology');
    setPanelOpen(true);
  }

  function handleOpenArtifactTab(artifact: ArtifactRefDto, runId?: string) {
    const targetRunId = runId ?? artifact.runId ?? inspectedRunId ?? liveRunId ?? undefined;
    upsertAndFocusTab({
      id: `artifact:${artifact.artifactId}`,
      kind: 'artifact',
      artifactId: artifact.artifactId,
      ...(targetRunId ? { runId: targetRunId } : {}),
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
    setInspectedRunId(runId);
    setActiveTabId('topology');
    setPanelOpen(true);
  }

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const contextValue = useMemo<ConversationWorkspaceContextValue>(
    () => ({
      applicationName: application.name,
      messageById,
      activeRunId: liveRunId,
      streamDsl: stream.dsl,
      pendingHumanTasks: humanTasksQuery.data?.tasks ?? [],
      onFocusNode: handleFocusNodeFromChat,
      onInspectNode: handleOpenNodeTab,
      onFocusEdge: handleFocusEdgeFromChat,
      onSelectArtifact: handleOpenArtifactTab,
      onOpenTopology: handleOpenTopology,
      onResolveHumanTask: handleResolveHumanTask,
      onOpenAttachmentTab: handleOpenAttachmentTab,
    }),
    [
      application.name,
      messageById,
      liveRunId,
      stream.dsl,
      humanTasksQuery.data?.tasks,
      handleFocusNodeFromChat,
      handleOpenNodeTab,
      handleFocusEdgeFromChat,
      handleOpenArtifactTab,
      handleOpenTopology,
      handleResolveHumanTask,
      handleOpenAttachmentTab,
    ],
  );

  const chatPane = (
    <ConversationWorkspaceContext.Provider value={contextValue}>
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
            activeConvId={activeConvId}
            showSuggestions={messages.length === 0}
            suggestions={defaultSuggestions}
            sending={sending}
            isRunActive={isRunActive}
            cancelling={cancelling}
            isCancellingState={liveSnapshot?.status === 'cancelling'}
            onRegisterRestoreDraft={registerRestoreDraft}
          />
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </ConversationWorkspaceContext.Provider>
  );

  const sideWorkspace = (
    <TabbedSideWorkspace
      conversationId={activeConvId}
      runId={inspectedRunId}
      liveRunId={liveRunId}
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
      onOpenNodeTab={(nodeId, label) =>
        handleOpenNodeTab(nodeId, inspectedRunId ?? undefined, label)
      }
      onOpenArtifactTab={(art) => handleOpenArtifactTab(art)}
      onOpenAttachmentTab={handleOpenAttachmentTab}
      onToggleMaximize={() => setMaximized((m) => !m)}
      onClose={() => {
        setMaximized(false);
        setPanelOpen(false);
      }}
    />
  );

  const sideOverlayVisible = panelOpen && (maximized || isNarrowViewport);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlayReturnFocusRef = useRef<HTMLElement | null>(null);

  // 覆盖层展示时把 Chat 面板设为 inert 并转移焦点，关闭后恢复原焦点，避免键盘/读屏操作被遮挡区域。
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

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[var(--background)]">
      {/* ResizablePanelGroup 与 Chat 面板常驻同一位置，避免开合侧边工作区时 Chat 重挂载丢失展开/输入状态 */}
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize={`${100 - panelSizePercent}%`} minSize="32%">
          <div
            className="flex h-full min-h-0 min-w-0 flex-col"
            inert={sideOverlayVisible}
            aria-hidden={sideOverlayVisible || undefined}
          >
            {chatPane}
          </div>
        </ResizablePanel>
        {panelOpen && !sideOverlayVisible && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel
              defaultSize={`${panelSizePercent}%`}
              minSize="28%"
              maxSize="68%"
              onResize={(size) => {
                const pct = typeof size === 'number' ? size : size.asPercentage;
                if (Number.isFinite(pct) && pct >= 28 && pct <= 68) {
                  window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(Math.round(pct)));
                }
              }}
            >
              {sideWorkspace}
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
      {sideOverlayVisible && (
        <div
          ref={overlayRef}
          role="region"
          aria-label="侧边工作区"
          tabIndex={-1}
          className="absolute inset-0 z-10 flex min-h-0 min-w-0 flex-col bg-[var(--background)] outline-none"
        >
          {sideWorkspace}
        </div>
      )}
    </div>
  );
}
