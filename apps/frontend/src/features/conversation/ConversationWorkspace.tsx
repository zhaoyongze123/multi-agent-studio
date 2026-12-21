import {
  createContext,
  lazy,
  Suspense,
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
  type PendingAttachment,
} from '@assistant-ui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDown,
  Check,
  Copy,
  FolderOpen,
  GitBranch,
  Loader2,
  MoreHorizontal,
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
  ConversationDto,
  ConversationMessagePartDto,
  ConversationStreamEvent,
  HumanTaskDto,
  MessageDto,
  ResourceAvatarDto,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { AttachmentChips } from '@/components/blocks/ai-elements/AttachmentChips';
import {
  detectClarificationPrompt,
  loadDraftText,
  saveDraftText,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import { ClarificationPromptCard } from '@/components/blocks/ai-elements/ClarificationPromptCard';
import {
  ConnectionStatusBanner,
  type ChatConnectionState,
} from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import {
  MessageActionBar,
  type MessageFeedbackRating,
} from '@/components/blocks/ai-elements/MessageActionBar';
import { MessagePartRenderer } from '@/components/blocks/ai-elements/MessagePartRenderer';
import { renderAttachmentIcon } from '@/components/composite/AttachmentItem';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import {
  runSnapshotQueryKey,
  useRunData,
  useRunStream,
  type RunSnapshotQueryData,
} from '@/hooks/useRunStream';
import { studioApi, type AgentItem } from '@/lib/api';
import { formatDurationMs, formatFullTimestamp, formatMessageTime } from '@/lib/format-time';
import { cn } from '@/lib/utils';
import { CanvasWorkspaceProvider, useCanvasWorkspace } from '@/stores/runtime-store';
import { BusinessResultCard } from './activity/BusinessResultCard';
import { AgentReportCard, extractBusinessCopyText } from './AgentReportCard';
import type { WorkspaceTab } from './TabbedSideWorkspace';

const TabbedSideWorkspace = lazy(() =>
  import('./TabbedSideWorkspace').then((m) => ({ default: m.TabbedSideWorkspace })),
);

const FIXED_WORKSPACE_TABS: WorkspaceTab[] = [
  { id: 'topology', kind: 'topology', title: '执行拓扑', closable: false },
  { id: 'files', kind: 'files', title: '产物与附件', closable: false },
];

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
  applicationAvatar?: ResourceAvatarDto | null;
  agentCatalog: Map<string, AgentItem>;
  messages: MessageDto[];
  messageById: Map<string, MessageDto>;
  lastAssistantMessageId: string | null;
  isBusy: boolean;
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
  onDownloadArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  onOpenAttachmentTab: (attachment: AttachmentRefDto) => void;
  onRegenerateMessage: (assistantMessageId: string) => void;
  onResummarizeRun: (runId: string) => void;
  onRerunFromMessage: (assistantMessageId: string) => void;
  onFeedbackMessage: (messageId: string, rating: MessageFeedbackRating) => void;
  onSubmitClarification: (values: Record<string, string>) => void;
  onRefreshConversation?: () => void;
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
        className={cn(
          'h-6 gap-1 px-1.5 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
          isCopied && 'text-[var(--success)]',
        )}
      >
        {isCopied ? (
          <Check className="h-3 w-3" />
        ) : (
          <Copy className="h-3 w-3" />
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
    <MessagePrimitive.Root className="group flex flex-col items-end gap-1">
      <div className="max-w-[88%] break-words rounded-2xl bg-[var(--muted)] px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap text-[var(--foreground)] [overflow-wrap:anywhere] sm:max-w-[78%] sm:px-4 sm:py-2.5">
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
      <div className="flex h-6 items-center gap-1.5 pr-0.5 text-[11px] tabular-nums text-[var(--muted-foreground)]">
        <ActionBarPrimitive.Root className="opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <MessageCopyButton />
        </ActionBarPrimitive.Root>
        {timeLabel && <span title={fullTime}>{timeLabel}</span>}
      </div>
    </MessagePrimitive.Root>
  );
}

function readMessageParts(msg?: MessageDto): ConversationMessagePartDto[] {
  const raw = msg?.metadata?.parts;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (p): p is ConversationMessagePartDto =>
      Boolean(p) &&
      typeof p === 'object' &&
      typeof (p as { kind?: unknown }).kind === 'string',
  );
}

function readMessageFeedback(msg?: MessageDto): MessageFeedbackRating {
  const raw = msg?.metadata?.feedback as { rating?: unknown } | undefined;
  if (raw?.rating === 'up' || raw?.rating === 'down') return raw.rating;
  return null;
}

function readMessageDurationMs(msg?: MessageDto): number | undefined {
  const raw = msg?.metadata?.durationMs;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
}

function normalizeMessageParts(
  msg: MessageDto,
  fallbackWorkflowName?: string | null,
): ConversationMessagePartDto[] {
  const rawParts = readMessageParts(msg);
  const parts: ConversationMessagePartDto[] = [...rawParts];

  const hasTextPart = parts.some((p) => p.kind === 'text' && p.text.trim().length > 0);
  const hasWorkflowPart = parts.some((p) => p.kind === 'workflow_call');

  if (msg.runId && !hasWorkflowPart) {
    parts.push({
      kind: 'workflow_call',
      callId: `wf_${msg.runId}`,
      toolName: 'start_workflow',
      workflowId: msg.runId,
      workflowName: fallbackWorkflowName?.trim() || '协作流程',
      runId: msg.runId,
      status: 'completed',
    });
  }

  if (!hasTextPart && msg.content.trim().length > 0) {
    const firstWorkflowIdx = parts.findIndex((p) => p.kind === 'workflow_call');
    const textPart: ConversationMessagePartDto = {
      kind: 'text',
      id: `part_fallback_${msg.id}`,
      phase: firstWorkflowIdx >= 0 ? 'intro' : 'reply',
      text: msg.content,
    };
    if (firstWorkflowIdx >= 0) {
      parts.splice(firstWorkflowIdx, 0, textPart);
    } else {
      parts.unshift(textPart);
    }
  }

  return parts;
}

/**
 * 统一 Assistant 消息渲染（单一信息层级）：
 * 1. 置顶 Assistant 身份头（头像 + 应用名 + 时间/耗时 + 状态 + 执行拓扑入口）
 * 2. 有序 Message Parts 流（intro -> tool_call -> workflow_call[仅协作时间线] -> conclusion[内联引用] -> structured_result[去卡片化] -> deliverable -> 折叠来源）
 * 3. 单一底部消息操作栏（副作用安全：关联工作流消息禁显示普通重新生成）
 */
function OrderedAssistantContent({ text }: { text: string }) {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  const sourceRunId =
    typeof msg?.metadata?.sourceRunId === 'string' ? msg.metadata.sourceRunId : null;
  const linkedRunId = msg?.runId ?? sourceRunId;

  const runData = useRunData(linkedRunId, {
    live: Boolean(linkedRunId && linkedRunId === ctx?.activeRunId),
    includeEvents: false,
  });

  if (!msg || !ctx) return null;

  const runSnapshot = runData.snapshot;
  const resolvedDsl =
    (linkedRunId && linkedRunId === ctx.activeRunId ? ctx.streamDsl : null) ?? runData.dsl;

  const normalizedParts = normalizeMessageParts(msg, resolvedDsl?.meta.name);
  const status = typeof msg.metadata?.status === 'string' ? msg.metadata.status : 'completed';
  const isStreaming = status === 'streaming';
  const isWakeup = msg.metadata?.kind === 'wakeup_summary';
  const isLastAssistant = ctx.lastAssistantMessageId === msgId;
  const feedback = readMessageFeedback(msg);
  const hasWorkflowCallPart = normalizedParts.some((p) => p.kind === 'workflow_call');

  const runDurationMs =
    runSnapshot?.startedAt && runSnapshot?.finishedAt
      ? Math.max(
          0,
          new Date(runSnapshot.finishedAt).getTime() - new Date(runSnapshot.startedAt).getTime(),
        )
      : undefined;
  const durationMs = readMessageDurationMs(msg) ?? runDurationMs;
  const timeLabel = formatMessageTime(msg.createdAt);
  const fullTimeTitle = formatFullTimestamp(msg.createdAt);
  const durationLabel = formatDurationMs(durationMs);

  const hasVisibleContent = normalizedParts.some((p) =>
    p.kind === 'text' ? p.text.trim().length > 0 : true,
  );
  const hasStructuredResultPart = normalizedParts.some((p) => p.kind === 'structured_result');
  const needsLegacyResultFallback =
    Boolean(msg.runId) &&
    runSnapshot?.status === 'completed' &&
    !hasStructuredResultPart &&
    Boolean(runData.runRecord?.outputJson ?? runSnapshot?.output);

  const clarificationSpec =
    isLastAssistant && !isStreaming && !isWakeup && !linkedRunId
      ? detectClarificationPrompt(msg)
      : null;

  const handleCitationSelect = (citation: SourceCitationItem) => {
    const targetRunId = citation.runId ?? linkedRunId;
    if (!targetRunId) return;
    if (citation.kind === 'artifact') {
      const matchedArt = (runSnapshot?.artifacts ?? []).find(
        (a) => a.artifactId === citation.targetId,
      );
      ctx.onSelectArtifact(
        matchedArt ?? {
          artifactId: citation.targetId,
          runId: targetRunId,
          nodeId: '',
          attempt: citation.attempt ?? 1,
          name: citation.label,
          mimeType: 'text/markdown',
          sizeBytes: 0,
          version: Number(citation.detail?.replace(/^v/i, '')) || 1,
        },
        targetRunId,
      );
    } else if (citation.kind === 'execution' || citation.kind === 'node') {
      ctx.onInspectNode(
        citation.targetId,
        targetRunId,
        citation.label,
        citation.attempt,
        citation.invocationId,
      );
    }
  };

  const runStatus = runSnapshot?.status;
  const isRunCompleted = runStatus === 'completed';
  const isRunFailedOrCancelled =
    runStatus === 'failed' || runStatus === 'cancelled' || runStatus === 'cancel_failed';

  return (
    <div
      data-testid={
        msg.runId
          ? `assistant-workflow-msg-${msg.runId}`
          : isWakeup
            ? 'wakeup-summary-msg'
            : 'main-agent-msg'
      }
      className="group/msg space-y-2.5"
    >
      {/* 1. 置顶统一 Assistant 身份头 */}
      <div
        data-testid="assistant-identity-header"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <ResourceAvatar
            avatar={ctx.applicationAvatar}
            name={ctx.applicationName}
            fallbackIcon="layers"
            size="xs"
            shape="circle"
            data-testid="assistant-brand-avatar"
          />
          <span className="break-words font-medium text-[var(--foreground)]">
            {ctx.applicationName}
          </span>
          {timeLabel && (
            <span
              title={fullTimeTitle}
              className="shrink-0 text-[11px] tabular-nums text-[var(--muted-foreground)]"
            >
              {timeLabel}
              {durationLabel ? ` · 耗时 ${durationLabel}` : ''}
            </span>
          )}
          {isWakeup && (
            <span className="inline-flex items-center gap-1 rounded bg-[var(--primary)]/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--primary)]">
              <Sparkles className="h-2.5 w-2.5 shrink-0" />
              异步结果汇报
            </span>
          )}
          {status === 'cancelled' && (
            <Badge variant="warning" className="text-[10px]">
              已停止生成
            </Badge>
          )}
          {status === 'failed' && (
            <Badge variant="danger" className="text-[10px]">
              响应异常
            </Badge>
          )}
          {runSnapshot && runSnapshot.status !== 'completed' && !isWakeup && (
            <StatusBadge status={runSnapshot.status} />
          )}
        </div>

        {linkedRunId && !hasWorkflowCallPart && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => ctx.onOpenTopology(linkedRunId)}
            className="h-7 shrink-0 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">执行拓扑</span>
            <span className="sm:hidden">拓扑</span>
          </Button>
        )}
      </div>

      {/* 2. 有序 Message Parts 主体 */}
      {hasVisibleContent ? (
        <MessagePartRenderer
          parts={normalizedParts}
          surface="reading"
          mode="business"
          isStreaming={isStreaming}
          runId={linkedRunId}
          dsl={resolvedDsl}
          collapsibleCitations
          onSelectArtifact={(art) => ctx.onSelectArtifact(art, art.runId || linkedRunId || '')}
          onDownloadArtifact={(art) => ctx.onDownloadArtifact(art, art.runId || linkedRunId || '')}
          onSelectCitation={handleCitationSelect}
          onOpenTopology={ctx.onOpenTopology}
          renderWorkflowCall={(wfPart) => (
            <AgentReportCard
              applicationName={ctx.applicationName}
              applicationAvatar={ctx.applicationAvatar}
              workflowName={wfPart.workflowName}
              agentCatalog={ctx.agentCatalog}
              messageId={msg.id}
              runId={wfPart.runId}
              dsl={wfPart.runId === ctx.activeRunId ? ctx.streamDsl : null}
              fallbackContent={msg.content}
              createdAt={msg.createdAt}
              isActiveRun={wfPart.runId === ctx.activeRunId}
              embeddedInOrderedParts
              pendingHumanTasks={ctx.pendingHumanTasks}
              onFocusNode={ctx.onFocusNode}
              onInspectNode={ctx.onInspectNode}
              onFocusEdge={ctx.onFocusEdge}
              onSelectArtifact={ctx.onSelectArtifact}
              onDownloadArtifact={ctx.onDownloadArtifact}
              onOpenTopology={ctx.onOpenTopology}
              onResolveHumanTask={ctx.onResolveHumanTask}
            />
          )}
        />
      ) : isStreaming ? (
        <div className="inline-flex items-center gap-1.5 py-1 text-xs text-[var(--muted-foreground)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
          <span>主 Agent 正在思考...</span>
        </div>
      ) : null}

      {/* 历史兼容兜底：旧版仅含 runId 无 structured_result part 的已完成消息 */}
      {needsLegacyResultFallback && msg.runId && (
        <BusinessResultCard
          output={runData.runRecord?.outputJson ?? runSnapshot?.output ?? null}
          dsl={resolvedDsl}
          runId={msg.runId}
          artifacts={runSnapshot?.artifacts ?? []}
          onSelectArtifact={(art) => ctx.onSelectArtifact(art, msg.runId!)}
          onDownloadArtifact={(art) => ctx.onDownloadArtifact(art, msg.runId!)}
          onSelectCitation={handleCitationSelect}
          onOpenTopology={ctx.onOpenTopology}
        />
      )}

      {isStreaming && hasVisibleContent && (
        <div className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
          <Loader2 className="h-3 w-3 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
          <span>正在生成…</span>
        </div>
      )}

      {clarificationSpec && (
        <ClarificationPromptCard
          spec={clarificationSpec}
          disabled={ctx.isBusy}
          onSubmit={ctx.onSubmitClarification}
        />
      )}

      {msg.metadata?.interactionRequired === true && !isStreaming && (
        <div
          data-testid="interaction-required-card"
          className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-[var(--foreground)]"
        >
          <div className="font-medium text-amber-700 dark:text-amber-300">
            需要外部平台人工交互确认
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            当前 Agent 在外部运行平台发起了交互确认请求，外部通道无法代为作答。请前往对应平台完成交互，或点击下方按钮刷新最新状态。
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void ctx.onRefreshConversation?.()
            }
          >
            刷新最新状态
          </Button>
        </div>
      )}

      {/* 3. 单一底部消息操作栏（严格区分普通对话与副作用工作流；时间与耗时已在顶部身份栏展示） */}
      {!isStreaming && (
        <MessageActionBar
          exportText={text}
          exportFilenamePrefix={ctx.applicationName}
          onRegenerate={!linkedRunId ? () => ctx.onRegenerateMessage(msgId) : undefined}
          onResummarize={
            linkedRunId && (isRunCompleted || isWakeup)
              ? () => ctx.onResummarizeRun(linkedRunId)
              : undefined
          }
          onRerun={
            msg.runId && isRunFailedOrCancelled
              ? () => ctx.onRerunFromMessage(msgId)
              : undefined
          }
          regenerating={ctx.isBusy}
          feedback={feedback}
          onFeedback={(next) => ctx.onFeedbackMessage(msgId, next)}
          alwaysVisible={isLastAssistant}
        />
      )}
    </div>
  );
}

function AssistantMessageRow() {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg) return null;
  return (
    <MessagePrimitive.Root className="w-full max-w-full sm:max-w-[94%]">
      <MessagePrimitive.Parts
        components={{
          Text: OrderedAssistantContent,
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
  applicationId,
  activeConvId,
  readOnlyNotice,
  showSuggestions,
  suggestions,
  sending,
  isMainAgentStreaming,
  isRunActive,
  activeRunId,
  cancelling,
  isCancellingState,
  onOpenTopology,
  onCancelWorkflowRun,
  onRegisterRestoreDraft,
}: {
  applicationId: string;
  activeConvId: string | null;
  readOnlyNotice?: string | null;
  showSuggestions: boolean;
  suggestions: string[];
  sending: boolean;
  isMainAgentStreaming: boolean;
  isRunActive: boolean;
  activeRunId: string | null;
  cancelling: boolean;
  isCancellingState: boolean;
  onOpenTopology: (runId: string) => void;
  onCancelWorkflowRun: () => void;
  onRegisterRestoreDraft: (fn: (draft: ComposerDraft) => void) => void;
}) {
  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const composerAttachments = useAuiState((s) => s.composer.attachments);
  const isReadOnly = Boolean(readOnlyNotice);
  const canSend =
    !isReadOnly && composerText.trim().length > 0 && !sending && !isMainAgentStreaming;
  const draftScopeKey = activeConvId ? `conv:${activeConvId}` : `new:${applicationId}`;
  const draftsByConvRef = useRef<Record<string, ComposerDraft>>({});
  const prevConvKeyRef = useRef<string>(draftScopeKey);
  const hydratedRef = useRef(false);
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

  // Hydrate initial localStorage draft once on mount
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const saved = loadDraftText(draftScopeKey);
    if (saved && !latestDraftRef.current.text) {
      aui.composer().setText(saved);
    }
  }, [aui, draftScopeKey]);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Persist current composer text to localStorage
  useEffect(() => {
    saveDraftText(draftScopeKey, composerText);
  }, [draftScopeKey, composerText]);

  // Smooth auto-grow textarea keeping single-row compact idle height on mobile
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [composerText]);

  useEffect(() => {
    const nextKey = draftScopeKey;
    const prevKey = prevConvKeyRef.current;
    if (prevKey !== nextKey) {
      draftsByConvRef.current[prevKey] = {
        text: latestDraftRef.current.text,
        files: [...latestDraftRef.current.files],
      };
      saveDraftText(prevKey, latestDraftRef.current.text);
      prevConvKeyRef.current = nextKey;
      const savedDraft = draftsByConvRef.current[nextKey] ?? {
        text: loadDraftText(nextKey),
        files: [],
      };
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
  }, [draftScopeKey, aui]);

  const stopDisabled = cancelling || isCancellingState;

  return (
    <div className="border-t border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 sm:px-4 sm:py-2">
      <div className="mx-auto w-full max-w-3xl space-y-1.5">
        {isRunActive && activeRunId && (
          <div
            data-testid="active-workflow-bar"
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-1.5 text-xs sm:px-3"
          >
            <div className="flex min-w-0 items-center gap-1.5 text-[var(--foreground)] sm:gap-2">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
              <span className="truncate">
                <span className="hidden sm:inline">
                  后台工作流执行中，你可以继续向主 Agent 提问或追问概念
                </span>
                <span className="sm:hidden">后台工作流执行中</span>
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenTopology(activeRunId)}
                className="h-6 gap-1 px-2 text-[11px]"
              >
                <GitBranch className="h-3 w-3" />
                <span className="hidden sm:inline">查看拓扑</span>
                <span className="sm:hidden">拓扑</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={stopDisabled}
                data-testid="cancel-run-btn"
                onClick={onCancelWorkflowRun}
                className="h-6 gap-1 px-2 text-[11px]"
              >
                <Square className="h-2.5 w-2.5" />
                {stopDisabled ? '取消中...' : '停止'}
              </Button>
            </div>
          </div>
        )}

        {readOnlyNotice && (
          <div
            data-testid="app-readonly-banner"
            className="flex items-center gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3 py-2 text-xs text-[var(--foreground)]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
            <span>{readOnlyNotice}</span>
          </div>
        )}

        {showSuggestions && !isReadOnly && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => aui.composer().setText(s)}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-left text-[11px] text-[var(--muted-foreground)] transition-colors hover:border-[var(--primary)]/50 hover:text-[var(--foreground)]"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-[var(--primary)]" />
                <span className="truncate">{s}</span>
              </button>
            ))}
          </div>
        )}

        <ComposerPrimitive.Root className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 shadow-xs transition-all duration-150 focus-within:border-[var(--primary)]/45 focus-within:ring-2 focus-within:ring-[var(--ring)]/20 sm:rounded-2xl sm:px-3">
          <ComposerPrimitive.AttachmentDropzone className="space-y-1 rounded-xl transition-colors data-[dragging=true]:bg-[var(--primary)]/[0.04]">
            <div className="flex flex-wrap gap-1.5 empty:hidden">
              <ComposerPrimitive.Attachments>
                {({ attachment }) => (
                  <ComposerAttachmentItem key={attachment.id} attachmentId={attachment.id} />
                )}
              </ComposerPrimitive.Attachments>
            </div>

            <ComposerPrimitive.Input
              ref={inputRef}
              data-testid="chat-input"
              rows={1}
              disabled={isReadOnly}
              placeholder={
                isReadOnly
                  ? '该应用已停用或归档，仅支持查阅历史记录...'
                  : '输入业务任务指令，可拖拽或粘贴文件...'
              }
              onPaste={(e) => {
                if (isReadOnly) return;
                const files = Array.from(e.clipboardData?.files ?? []);
                if (files.length === 0) return;
                e.preventDefault();
                for (const file of files) {
                  void aui
                    .composer()
                    .addAttachment(file)
                    .catch(() => undefined);
                }
              }}
              className="min-h-[30px] max-h-36 w-full resize-none border-0 bg-transparent px-0.5 py-0.5 text-sm leading-snug text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[34px]"
            />

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)]/50 pt-1">
              <div className="flex items-center gap-2">
                <ComposerPrimitive.AddAttachment asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={sending || isReadOnly}
                    data-testid="chat-add-attachment-btn"
                    aria-label="上传附件"
                    title="上传附件"
                    className="h-7 gap-1 px-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] sm:px-2"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">添加附件</span>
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
                      variant="outline"
                      size="sm"
                      data-testid="cancel-turn-btn"
                      className="h-7 shrink-0 gap-1 rounded-lg px-2.5 text-xs"
                    >
                      <Square className="h-3 w-3" />
                      停止回复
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
                      className="h-7 shrink-0 gap-1 rounded-lg px-2.5 text-xs sm:px-3"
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
export function ConversationWorkspace(props: ConversationWorkspaceProps) {
  return (
    <CanvasWorkspaceProvider mode="live">
      <ConversationWorkspaceInner {...props} />
    </CanvasWorkspaceProvider>
  );
}

function ConversationWorkspaceInner({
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
  const [convConnectionState, setConvConnectionState] = useState<ChatConnectionState>('idle');
  const [convReconnectSeq, setConvReconnectSeq] = useState(0);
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

  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const focusExecutionTarget = useCanvasWorkspace((s) => s.focusExecutionTarget);
  const stream = useRunStream(liveRunId);
  const liveSnapshot = stream.snapshot;

  const isRunActive = Boolean(
    liveRunId &&
    (!liveSnapshot ||
      liveSnapshot.runId !== liveRunId ||
      liveSnapshot.status === 'pending' ||
      liveSnapshot.status === 'running' ||
      liveSnapshot.status === 'waiting_human' ||
      liveSnapshot.status === 'cancelling'),
  );

  const agentsCatalogQuery = useQuery({
    queryKey: ['agents'],
    queryFn: () => studioApi.listAgents(),
    staleTime: 5 * 60_000,
  });
  const agentCatalog = useMemo(
    () => new Map((agentsCatalogQuery.data?.agents ?? []).map((a) => [a.agentId, a])),
    [agentsCatalogQuery.data?.agents],
  );

  const isReadOnlyApp = application.status === 'disabled' || application.status === 'archived';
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
      `请核对批次 BATCH-2026-001 的出库实发与开票差异，并通过后发起审批。`,
      '请使用「' + application.name + '」执行一次标准业务任务',
    ];
  }, [application.name, application.suggestedPrompts]);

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
  const isMainAgentStreaming = messages.some(
    (m) => m.role === 'assistant' && m.metadata?.status === 'streaming',
  );

  useEffect(() => {
    const latestWithRun = [...messages].reverse().find((m) => m.runId);
    const nextRunId = latestWithRun?.runId ?? null;
    if (nextRunId && nextRunId !== liveRunId) {
      setLiveRunId(nextRunId);
      setInspectedRunId(nextRunId);
    } else if (!nextRunId) {
      setLiveRunId(null);
      setInspectedRunId(null);
    }
  }, [activeConvId, messages, liveRunId]);

  useEffect(() => {
    if (!activeConvId || typeof EventSource === 'undefined') {
      setConvConnectionState('idle');
      return;
    }
    const convId = activeConvId;
    setConvConnectionState('connecting');
    const es = new EventSource(`/api/conversations/${encodeURIComponent(convId)}/stream`);

    const updateCache = (updater: (prev: MessageDto[]) => MessageDto[]) => {
      queryClient.setQueryData<{
        conversation: NonNullable<typeof detailQuery.data>['conversation'];
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', convId], (old) => {
        if (!old) return old;
        return { ...old, messages: updater(old.messages) };
      });
    };

    let hasOpenedOnce = false;
    let autoReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let autoReconnectAttempt = 0;

    es.onopen = () => {
      autoReconnectAttempt = 0;
      setConvConnectionState('connected');
      const state = queryClient.getQueryState(['conversation', convId]);
      const fetchedRecently = Boolean(
        state?.dataUpdatedAt && Date.now() - state.dataUpdatedAt < 5_000,
      );
      if (hasOpenedOnce || !fetchedRecently) {
        void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
        if (hasOpenedOnce) {
          void queryClient.invalidateQueries({ queryKey: ['conversations', application.id] });
        }
      }
      hasOpenedOnce = true;
    };

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        if (autoReconnectAttempt < 5 && !autoReconnectTimer) {
          const delayMs = Math.min(1000 * 2 ** autoReconnectAttempt, 8000);
          autoReconnectAttempt += 1;
          setConvConnectionState('reconnecting');
          autoReconnectTimer = setTimeout(() => {
            autoReconnectTimer = null;
            setConvReconnectSeq((s) => s + 1);
          }, delayMs);
        } else {
          setConvConnectionState('error');
        }
        return;
      }
      setConvConnectionState('reconnecting');
    };

    // Coalesce high-frequency message.delta frames to at most 1 cache update per animation frame (~60fps)
    const pendingDeltas = new Map<string, { messageId: string; partId?: string; delta: string }>();
    let rafId: number | null = null;

    const flushPendingDeltas = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (pendingDeltas.size === 0) return;
      const batch = Array.from(pendingDeltas.values());
      pendingDeltas.clear();

      updateCache((prev) =>
        prev.map((m) => {
          const matching = batch.filter((b) => b.messageId === m.id);
          if (matching.length === 0) return m;
          let nextParts = readMessageParts(m);
          let appendedContent = '';
          for (const item of matching) {
            appendedContent += item.delta;
            if (item.partId) {
              const idx = nextParts.findIndex(
                (p) => p.kind === 'text' && p.id === item.partId,
              );
              if (idx >= 0) {
                nextParts = nextParts.map((p, i) =>
                  i === idx && p.kind === 'text' ? { ...p, text: `${p.text}${item.delta}` } : p,
                );
              } else {
                nextParts = [...nextParts, { kind: 'text', id: item.partId, text: item.delta }];
              }
            } else if (nextParts.length > 0) {
              const lastTextIdx = [...nextParts].reverse().findIndex((p) => p.kind === 'text');
              if (lastTextIdx >= 0) {
                const actualIdx = nextParts.length - 1 - lastTextIdx;
                nextParts = nextParts.map((p, i) =>
                  i === actualIdx && p.kind === 'text'
                    ? { ...p, text: `${p.text}${item.delta}` }
                    : p,
                );
              }
            }
          }
          return {
            ...m,
            content: `${m.content}${appendedContent}`,
            metadata: { ...(m.metadata ?? {}), parts: nextParts },
          };
        }),
      );
    };

    const scheduleDeltaFlush = () => {
      if (rafId !== null) return;
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          flushPendingDeltas();
        });
      } else {
        flushPendingDeltas();
      }
    };

    es.onmessage = (ev) => {
      try {
        const event = JSON.parse(ev.data) as ConversationStreamEvent;
        if (event.type === 'message.delta') {
          const key = `${event.messageId}::${event.partId ?? ''}`;
          const prev = pendingDeltas.get(key);
          if (prev) {
            prev.delta += event.delta;
          } else {
            pendingDeltas.set(key, {
              messageId: event.messageId,
              partId: event.partId,
              delta: event.delta,
            });
          }
          scheduleDeltaFlush();
          return;
        }

        flushPendingDeltas();

        if (event.type === 'message.created') {
          updateCache((prev) => {
            if (prev.some((m) => m.id === event.message.id)) return prev;
            return [...prev, event.message];
          });
        } else if (event.type === 'message.updated') {
          updateCache((prev) =>
            prev.some((m) => m.id === event.message.id)
              ? prev.map((m) => (m.id === event.message.id ? event.message : m))
              : [...prev, event.message],
          );
        } else if (event.type === 'message.tool_call') {
          updateCache((prev) =>
            prev.map((m) => {
              if (m.id !== event.messageId) return m;
              const prevParts = readMessageParts(m);
              const idx = prevParts.findIndex(
                (p) => p.kind === 'tool_call' && p.callId === event.part.callId,
              );
              const nextParts =
                idx >= 0
                  ? prevParts.map((p, i) => (i === idx ? event.part : p))
                  : [...prevParts, event.part];
              return {
                ...m,
                metadata: { ...(m.metadata ?? {}), parts: nextParts },
              };
            }),
          );
        } else if (event.type === 'message.workflow_started') {
          updateCache((prev) =>
            prev.map((m) => {
              if (m.id !== event.messageId) return m;
              const prevParts = readMessageParts(m);
              const nextParts = prevParts.some(
                (p) => p.kind === 'workflow_call' && p.runId === event.runId,
              )
                ? prevParts
                : [...prevParts, event.part];
              return {
                ...m,
                runId: event.runId,
                metadata: { ...(m.metadata ?? {}), parts: nextParts },
              };
            }),
          );
          setLiveRunId(event.runId);
          setInspectedRunId(event.runId);
          setPanelOpen(true);
          setActiveTabId('topology');
        } else if (event.type === 'message.completed') {
          updateCache((prev) =>
            prev.some((m) => m.id === event.message.id)
              ? prev.map((m) => (m.id === event.message.id ? event.message : m))
              : [...prev, event.message],
          );
          void queryClient.invalidateQueries({ queryKey: ['conversations', application.id] });
        }
      } catch {
        // Ignore malformed SSE frames
      }
    };

    return () => {
      if (autoReconnectTimer) {
        clearTimeout(autoReconnectTimer);
        autoReconnectTimer = null;
      }
      flushPendingDeltas();
      es.close();
    };
  }, [activeConvId, application.id, convReconnectSeq, queryClient]);

  useEffect(() => {
    setTabs(FIXED_WORKSPACE_TABS);
    setActiveTabId('topology');
    setSelectedNodeId(null);
  }, [activeConvId, setSelectedNodeId]);

  const upsertSentMessagesCache = useCallback(
    (
      targetConvId: string,
      res: {
        userMessage: MessageDto;
        assistantMessage: MessageDto;
      },
    ) => {
      queryClient.setQueryData<{
        conversation: ConversationDto;
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', targetConvId], (old) => {
        if (!old) return old;
        const nextMessages = [...old.messages];
        for (const msg of [res.userMessage, res.assistantMessage]) {
          const idx = nextMessages.findIndex((m) => m.id === msg.id);
          if (idx >= 0) {
            nextMessages[idx] = { ...msg, ...nextMessages[idx] };
          } else {
            nextMessages.push(msg);
          }
        }
        return {
          ...old,
          conversation: {
            ...old.conversation,
            updatedAt: res.assistantMessage.createdAt,
          },
          messages: nextMessages,
        };
      });
      queryClient.setQueryData<{ conversations: ConversationDto[] }>(
        ['conversations', application.id],
        (old) => {
          if (!old) return old;
          const idx = old.conversations.findIndex((c) => c.id === targetConvId);
          if (idx < 0) return old;
          const updated: ConversationDto = {
            ...old.conversations[idx]!,
            updatedAt: res.assistantMessage.createdAt,
          };
          const rest = old.conversations.filter((c) => c.id !== targetConvId);
          return { conversations: [updated, ...rest] };
        },
      );
    },
    [application.id, queryClient],
  );

  const ensureConversationId = useCallback(
    async (titleHint?: string): Promise<string> => {
      if (activeConvId) return activeConvId;
      const created = await studioApi.createConversation(application.id, {
        title: titleHint ? titleHint.slice(0, 40) : '新对话',
      });
      queryClient.setQueryData<{ conversations: ConversationDto[] }>(
        ['conversations', application.id],
        (old) => {
          const list = old?.conversations ?? [];
          if (list.some((c) => c.id === created.id)) return old;
          return { conversations: [created, ...list] };
        },
      );
      queryClient.setQueryData<{
        conversation: ConversationDto;
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', created.id], (old) =>
        old ?? { conversation: created, messages: [], attachments: [] },
      );
      setActiveConvId(created.id);
      onConversationChange?.(created.id);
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

  const handleCancelTurn = useCallback(async () => {
    if (!activeConvId) return;
    try {
      await studioApi.cancelConversationTurn(activeConvId);
    } catch {
      // Best-effort turn stop
    }
  }, [activeConvId]);

  const runtime = useExternalStoreRuntime<MessageDto>({
    isRunning: sending || isMainAgentStreaming,
    messages,
    adapters: {
      attachments: attachmentAdapter,
    },
    convertMessage: (m) => {
      if (m.role === 'user') {
        return {
          id: m.id,
          role: 'user',
          content: [{ type: 'text', text: m.content || ' ' }],
          createdAt: new Date(m.createdAt),
        };
      }
      const parts = readMessageParts(m);
      const textFromParts = parts
        .filter((p): p is Extract<ConversationMessagePartDto, { kind: 'text' }> => p.kind === 'text')
        .map((p) => p.text.trim())
        .filter(Boolean)
        .join('\n\n');
      const sourceRunId =
        m.runId ?? (typeof m.metadata?.sourceRunId === 'string' ? m.metadata.sourceRunId : null);
      let copyableText = textFromParts || m.content;
      if (sourceRunId && !textFromParts) {
        const cached = queryClient.getQueryData<RunSnapshotQueryData>(
          runSnapshotQueryKey(sourceRunId),
        );
        const snap = liveSnapshot?.runId === sourceRunId ? liveSnapshot : (cached?.snapshot ?? null);
        copyableText = extractBusinessCopyText(
          cached?.run?.outputJson,
          snap,
          m.content,
          cached?.dsl ?? stream.dsl,
        );
      }
      return {
        id: m.id,
        role: 'assistant',
        content: [{ type: 'text', text: copyableText || ' ' }],
        createdAt: new Date(m.createdAt),
      };
    },
    onNew: async (append) => {
      const text = append.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!text || sendingRef.current || isMainAgentStreaming) return;
      sendingRef.current = true;
      setSending(true);
      try {
        const targetConvId = await ensureConversationId(text);
        const attachmentIds = (append.attachments ?? []).map((att) => att.id).filter(Boolean);
        const res = await studioApi.sendMessage(targetConvId, {
          content: text,
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        });
        if (res.run?.runId) {
          setLiveRunId(res.run.runId);
          setInspectedRunId(res.run.runId);
          setPanelOpen(true);
          setActiveTabId('topology');
        }
        upsertSentMessagesCache(targetConvId, res);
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
    onCancel: handleCancelTurn,
  });

  async function handleResolveHumanTask(taskId: string, response: Record<string, unknown>) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(liveRunId) }),
      queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
    ]);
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

  const handleDownloadArtifact = useCallback(
    async (artifact: ArtifactRefDto, runId?: string) => {
      const targetRunId = runId || artifact.runId || inspectedRunId || liveRunId;
      if (!targetRunId) {
        toast.error('缺少运行标识，无法下载产物');
        return;
      }
      try {
        const res = await fetch(
          `/api/runs/${encodeURIComponent(targetRunId)}/artifacts/${encodeURIComponent(artifact.artifactId)}/download`,
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: 无法下载产物`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = artifact.name || artifact.artifactId;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        toast.success(`已下载 ${artifact.name}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '下载产物失败');
      }
    },
    [inspectedRunId, liveRunId],
  );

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

  const sendPlainMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sendingRef.current || isMainAgentStreaming) return;
      sendingRef.current = true;
      setSending(true);
      try {
        const targetConvId = await ensureConversationId(trimmed);
        const res = await studioApi.sendMessage(targetConvId, { content: trimmed });
        if (res.run?.runId) {
          setLiveRunId(res.run.runId);
          setInspectedRunId(res.run.runId);
          setPanelOpen(true);
          setActiveTabId('topology');
        }
        upsertSentMessagesCache(targetConvId, res);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '发送消息失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [ensureConversationId, isMainAgentStreaming, upsertSentMessagesCache],
  );

  const handleRegenerateMessage = useCallback(
    (assistantMessageId: string) => {
      const target = messages.find((m) => m.id === assistantMessageId);
      // 副作用防护：工作流执行消息或任务汇总消息绝不允许走普通重新生成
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
        queryClient.setQueryData<{
          conversation: NonNullable<typeof detailQuery.data>['conversation'];
          messages: MessageDto[];
          attachments: AttachmentRefDto[];
        }>(['conversation', activeConvId], (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === updated.id ? updated : m)),
          };
        });
        toast.success(
          rating === 'up' ? '感谢正向反馈' : rating === 'down' ? '已记录改进反馈' : '已取消反馈',
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '提交反馈失败');
      }
    },
    [activeConvId, queryClient],
  );

  const handleSubmitClarification = useCallback(
    (values: Record<string, string>) => {
      const summary = Object.entries(values)
        .map(([k, v]) => (k === 'batchId' ? `批次号为 ${v}，请立即开始核验` : `${k}: ${v}`))
        .join('，');
      void sendPlainMessage(summary);
    },
    [sendPlainMessage],
  );

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const lastAssistantMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'assistant') return messages[i]!.id;
    }
    return null;
  }, [messages]);

  const effectiveConnectionState: ChatConnectionState = useMemo(() => {
    if (convConnectionState === 'error' || stream.connectionState === 'error') return 'error';
    if (convConnectionState === 'reconnecting' || stream.connectionState === 'reconnecting') {
      return 'reconnecting';
    }
    return convConnectionState;
  }, [convConnectionState, stream.connectionState]);

  const handleReconnectAll = useCallback(() => {
    setConvReconnectSeq((s) => s + 1);
    stream.retry();
  }, [stream]);

  const contextValue = useMemo<ConversationWorkspaceContextValue>(
    () => ({
      applicationName: application.name,
      applicationAvatar: application.avatar ?? null,
      agentCatalog,
      messages,
      messageById,
      lastAssistantMessageId,
      isBusy: sending || isMainAgentStreaming,
      activeRunId: liveRunId,
      streamDsl: stream.dsl,
      pendingHumanTasks: stream.humanTasks,
      onFocusNode: handleFocusNodeFromChat,
      onInspectNode: handleOpenNodeTab,
      onFocusEdge: handleFocusEdgeFromChat,
      onSelectArtifact: handleOpenArtifactTab,
      onDownloadArtifact: (art, rId) => void handleDownloadArtifact(art, rId),
      onOpenTopology: handleOpenTopology,
      onResolveHumanTask: handleResolveHumanTask,
      onOpenAttachmentTab: handleOpenAttachmentTab,
      onRegenerateMessage: handleRegenerateMessage,
      onResummarizeRun: (runId) => void handleResummarizeRun(runId),
      onRerunFromMessage: handleRerunFromMessage,
      onFeedbackMessage: (msgId, rating) => void handleFeedbackMessage(msgId, rating),
      onSubmitClarification: handleSubmitClarification,
      onRefreshConversation: () => {
        if (activeConvId) {
          void queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
        }
      },
    }),
    [
      application.name,
      application.avatar,
      agentCatalog,
      messages,
      messageById,
      lastAssistantMessageId,
      sending,
      isMainAgentStreaming,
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
      handleRegenerateMessage,
      handleResummarizeRun,
      handleRerunFromMessage,
      handleFeedbackMessage,
      handleSubmitClarification,
    ],
  );

  const chatPane = (
    <ConversationWorkspaceContext.Provider value={contextValue}>
      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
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
            {/* Desktop header workspace buttons */}
            <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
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
            {/* Mobile compact workspace menu */}
            <div className="flex shrink-0 items-center sm:hidden">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant={panelOpen ? 'default' : 'outline'}
                    size="sm"
                    aria-label="打开工作区菜单"
                    data-testid="mobile-workspace-menu-btn"
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                    <span>工作区</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-40 p-1" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTabId('topology');
                      setPanelOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]"
                  >
                    <GitBranch className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    执行拓扑
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTabId('files');
                      setPanelOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    产物与附件
                  </button>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <ConnectionStatusBanner
            state={effectiveConnectionState}
            detail={stream.error?.message}
            onReconnect={handleReconnectAll}
          />

          <div className="relative min-h-0 flex-1">
            <ThreadPrimitive.Viewport className="h-full overflow-y-auto px-3 py-3 pb-6 sm:px-4 sm:py-4 sm:pb-8">
              <div className="mx-auto flex w-full max-w-3xl flex-col space-y-4 sm:space-y-5">
                {((conversationsQuery.isLoading && !activeConvId) ||
                  (Boolean(activeConvId) && detailQuery.isLoading && messages.length === 0)) ? (
                  <div
                    data-testid="chat-thread-skeleton"
                    className="space-y-6 py-4"
                    aria-label="正在加载会话内容"
                  >
                    <div className="flex justify-end">
                      <Skeleton className="h-10 w-64 rounded-2xl" />
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Skeleton className="h-6 w-6 rounded-md" />
                        <Skeleton className="h-4 w-36" />
                      </div>
                      <Skeleton className="h-4 w-11/12" />
                      <Skeleton className="h-11 w-full rounded-xl" />
                      <Skeleton className="h-32 w-full rounded-xl" />
                    </div>
                  </div>
                ) : messages.length === 0 ? (
                  <div
                    data-testid="chat-welcome-screen"
                    className="mx-auto flex max-w-xl flex-col items-center justify-center gap-4 py-10 text-center sm:py-16"
                  >
                    <ResourceAvatar
                      avatar={application.avatar}
                      name={application.name}
                      fallbackIcon="layers"
                      size="xl"
                      data-testid="chat-welcome-avatar"
                    />
                    <div className="space-y-1.5">
                      <h2 className="text-base font-semibold text-[var(--foreground)]">
                        {application.name}
                      </h2>
                      <p className="text-xs leading-relaxed text-[var(--muted-foreground)] sm:text-sm">
                        {application.welcomeMessage ||
                          application.summary ||
                          application.description ||
                          '输入您的业务需求或上传任务文件，多智能体团队将协同处理并实时汇报进度。'}
                      </p>
                    </div>
                    {!isReadOnlyApp && configuredSuggestions.length > 0 && (
                      <div className="grid w-full grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
                        {configuredSuggestions.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={sending || isMainAgentStreaming}
                            onClick={() => void sendPlainMessage(prompt)}
                            className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-left text-xs leading-snug text-[var(--foreground)] transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]/40 disabled:opacity-50"
                          >
                            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                            <span className="line-clamp-2">{prompt}</span>
                          </button>
                        ))}
                      </div>
                    )}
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
                className="absolute right-4 bottom-3 z-20 h-8 w-8 rounded-full bg-[var(--card)]/95 shadow-md backdrop-blur-xs disabled:hidden"
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
            </ThreadPrimitive.ScrollToBottom>
          </div>

          <ComposerDock
            applicationId={application.id}
            activeConvId={activeConvId}
            readOnlyNotice={readOnlyNotice}
            showSuggestions={false}
            suggestions={configuredSuggestions}
            sending={sending}
            isMainAgentStreaming={isMainAgentStreaming}
            isRunActive={isRunActive}
            activeRunId={liveRunId}
            cancelling={cancelling}
            isCancellingState={liveSnapshot?.status === 'cancelling'}
            onOpenTopology={handleOpenTopology}
            onCancelWorkflowRun={() => void handleCancelRun()}
            onRegisterRestoreDraft={registerRestoreDraft}
          />
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </ConversationWorkspaceContext.Provider>
  );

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
    </Suspense>
  );

  const sideOverlayVisible = panelOpen && (maximized || isNarrowViewport);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlayReturnFocusRef = useRef<HTMLElement | null>(null);

  // 覆盖层展示时把 Chat 面板设为 inert 并转移焦点，关闭后恢复原焦点，避免键盘/读屏操作被遮挡区域；Esc 关闭覆盖层或停止生成。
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
      } else if (isMainAgentStreaming) {
        e.preventDefault();
        void handleCancelTurn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [maximized, isMainAgentStreaming, handleCancelTurn]);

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
