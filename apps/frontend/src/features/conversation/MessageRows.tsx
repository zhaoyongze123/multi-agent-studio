import { createContext, memo, useContext, useEffect, useState } from 'react';
import { ActionBarPrimitive, MessagePrimitive, useAuiState } from '@assistant-ui/react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import {
  sanitizeSuggestedFollowups,
  type ArtifactRefDto,
  type AttachmentRefDto,
  type ContextReferenceLocator,
  type ConversationMessagePartDto,
  type HumanTaskDto,
  type MessageDto,
  type MessageIntent,
  type ResourceAvatarDto,
  type SuggestedFollowup,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { AttachmentChips } from '@/components/blocks/ai-elements/AttachmentChips';
import {
  MessageActionBar,
  type MessageFeedbackRating,
} from '@/components/blocks/ai-elements/MessageActionBar';
import {
  detectClarificationPrompt,
  formatToolDisplayName,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import { ClarificationPromptCard } from '@/components/blocks/ai-elements/ClarificationPromptCard';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { SlidingNumber } from '@/components/motion-primitives/sliding-number';
import { TextMorph } from '@/components/motion-primitives/text-morph';
import { TextShimmer } from '@/components/motion-primitives/text-shimmer';
import { useElapsedSeconds } from '@/hooks/useElapsedTimer';
import { useRunData } from '@/hooks/useRunStream';
import type { AgentItem } from '@/lib/api';
import { formatFullTimestamp, formatMessageTime } from '@/lib/format-time';
import { cn } from '@/lib/utils';
import { BusinessResultCard } from './activity/BusinessResultCard';
import { AgentReportCard } from './AgentReportCard';
import {
  normalizeMessageParts,
  readMessageDurationMs,
  readMessageFeedback,
} from './conversation-helpers';
import { MessagePartRenderer } from '@/components/blocks/ai-elements/MessagePartRenderer';
import { SentQuoteBlock } from './QuoteBlocks';
import { SuggestedFollowups } from './SuggestedFollowups';

export interface ConversationWorkspaceContextValue {
  applicationName: string;
  applicationAvatar?: ResourceAvatarDto | null;
  agentCatalog: Map<string, AgentItem>;
  messages: MessageDto[];
  messageById: Map<string, MessageDto>;
  lastAssistantMessageId: string | null;
  isBusy: boolean;
  isReadOnlyApp: boolean;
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
  onSelectArtifact: (
    artifact: ArtifactRefDto,
    runId: string,
    locator?: ContextReferenceLocator,
  ) => void;
  onDownloadArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onAskCitation: (citation: SourceCitationItem) => void;
  onSuggestedFollowup: (followup: SuggestedFollowup) => void;
  onResolveHumanTask: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  onOpenAttachmentTab: (attachment: AttachmentRefDto) => void;
  onRegenerateMessage: (assistantMessageId: string) => void;
  onResummarizeRun: (runId: string) => void;
  onRerunFromMessage: (assistantMessageId: string) => void;
  onFeedbackMessage: (messageId: string, rating: MessageFeedbackRating) => void;
  onSubmitClarification: (values: Record<string, string>) => void;
  onLocateMessage: (messageId: string) => void;
  onQuoteMessage: (quote: { text: string; messageId: string }) => void;
  onSelectionAction: (
    intent: MessageIntent,
    payload: { text: string; messageId: string; prompt: string },
  ) => Promise<void>;
  /** 跨日期分隔标签（仅当天首条消息存在） */
  dateDividerByMessageId?: Map<string, string>;
  onRefreshConversation?: () => void;
}

export const ConversationWorkspaceContext =
  createContext<ConversationWorkspaceContextValue | null>(null);

function MessageCopyButton() {
  const isCopied = useAuiState((s) => s.message.isCopied);
  return (
    <ActionBarPrimitive.Copy asChild>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        title={isCopied ? '已复制' : '复制'}
        aria-label={isCopied ? '已复制' : '复制'}
        data-testid="msg-copy-btn"
        className={cn(
          'h-6 w-6 text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
          isCopied && 'text-[var(--success)]',
        )}
      >
        {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      </Button>
    </ActionBarPrimitive.Copy>
  );
}

interface UserMessageBodyProps {
  msg: MessageDto;
  dateDivider?: string;
  onLocateMessage: (messageId: string) => void;
  onOpenAttachmentTab: (attachment: AttachmentRefDto) => void;
}

const UserMessageBody = memo(function UserMessageBody({
  msg,
  dateDivider,
  onLocateMessage,
  onOpenAttachmentTab,
}: UserMessageBodyProps) {
  const [expanded, setExpanded] = useState(false);
  const timeLabel = formatMessageTime(msg.createdAt);
  const fullTime = formatFullTimestamp(msg.createdAt);
  const isLong = msg.content.length > 360 || msg.content.split('\n').length > 8;

  return (
    <>
      {dateDivider && (
        <div
          data-testid="date-divider"
          className="my-2 flex items-center gap-3 text-[11px] text-[var(--muted-foreground)]"
        >
          <span className="h-px flex-1 bg-[var(--border)]/60" />
          <span>{dateDivider}</span>
          <span className="h-px flex-1 bg-[var(--border)]/60" />
        </div>
      )}
      <MessagePrimitive.Root
        className="group flex flex-col items-end gap-1"
        // 用户消息不作为引用来源（不能引用自己），且不参与划选引用
        data-aui-quote-selectable="false"
      >
        <div className="max-w-[88%] break-words rounded-2xl bg-[var(--muted)] px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap text-[var(--foreground)] [overflow-wrap:anywhere] sm:max-w-[78%] sm:px-4 sm:py-2.5">
          <MessagePrimitive.Quote>
            {({ text, messageId: sourceMessageId }) => (
              <SentQuoteBlock
                text={text}
                sourceMessageId={sourceMessageId}
                onLocate={onLocateMessage}
                className="mb-1.5"
              />
            )}
          </MessagePrimitive.Quote>
          <div className={cn(isLong && !expanded && 'line-clamp-6')}>{msg.content}</div>
          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
            >
              {expanded ? '收起' : '展开全部'}
            </button>
          )}
        </div>
        {msg.attachments.length > 0 && (
          <AttachmentChips
            items={msg.attachments}
            testIdPrefix="msg-attachment"
            onSelect={(item) => {
              const found = msg.attachments.find((a) => a.id === item.id);
              if (found) onOpenAttachmentTab(found);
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
    </>
  );
});

export function UserMessageRow() {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg || !ctx) return null;
  const dateDivider = ctx.dateDividerByMessageId?.get(msgId);

  return (
    <UserMessageBody
      msg={msg}
      dateDivider={dateDivider}
      onLocateMessage={ctx.onLocateMessage}
      onOpenAttachmentTab={ctx.onOpenAttachmentTab}
    />
  );
}

function ElapsedTimerChip({
  startedAt,
  active,
  finalDurationMs,
}: {
  startedAt?: string | null;
  active: boolean;
  finalDurationMs?: number | null;
}) {
  const elapsed = useElapsedSeconds(startedAt, active, finalDurationMs);
  if (!elapsed.hasValue) return null;
  if (elapsed.totalSeconds === 0 && elapsed.ms > 0 && elapsed.ms < 1000) {
    return <span className="font-mono text-[11px] tabular-nums">· {elapsed.ms}ms</span>;
  }
  return (
    <span className="inline-flex items-center gap-0.5 font-mono text-[11px] tabular-nums">
      <span>·</span>
      {elapsed.minutes > 0 && (
        <>
          <SlidingNumber value={elapsed.minutes} />
          <span>m</span>
        </>
      )}
      <SlidingNumber value={elapsed.seconds} padStart={elapsed.minutes > 0} />
      <span>s</span>
    </span>
  );
}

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

  const resolvedDsl =
    (linkedRunId && linkedRunId === ctx.activeRunId ? ctx.streamDsl : null) ?? runData.dsl;

  return (
    <AssistantMessageBody
      msgId={msgId}
      msg={msg}
      text={text}
      linkedRunId={linkedRunId}
      runSnapshot={runData.snapshot}
      runOutputJson={runData.runRecord?.outputJson}
      resolvedDsl={resolvedDsl}
      isLastAssistant={ctx.lastAssistantMessageId === msgId}
      ctx={ctx}
    />
  );
}

interface AssistantMessageBodyProps {
  msgId: string;
  msg: MessageDto;
  text: string;
  linkedRunId: string | null;
  runSnapshot: ReturnType<typeof useRunData>['snapshot'];
  runOutputJson: Record<string, unknown> | null | undefined;
  resolvedDsl: WorkflowDSL | null;
  isLastAssistant: boolean;
  ctx: ConversationWorkspaceContextValue;
}

const AssistantMessageBody = memo(function AssistantMessageBody({
  msgId,
  msg,
  text,
  linkedRunId,
  runSnapshot,
  runOutputJson,
  resolvedDsl,
  isLastAssistant,
  ctx,
}: AssistantMessageBodyProps) {
  const normalizedParts = normalizeMessageParts(msg, resolvedDsl?.meta.name);
  const status = typeof msg.metadata?.status === 'string' ? msg.metadata.status : 'completed';
  const isStreaming = status === 'streaming';
  const [sawStreaming, setSawStreaming] = useState(isStreaming);

  useEffect(() => {
    if (isStreaming) {
      setSawStreaming(true);
    }
  }, [isStreaming]);

  const isWakeup = msg.metadata?.kind === 'wakeup_summary';
  const feedback = readMessageFeedback(msg);
  const suggestedFollowups = sanitizeSuggestedFollowups(msg.suggestedFollowups);
  const canShowFollowups =
    isLastAssistant &&
    !isStreaming &&
    status === 'completed' &&
    !ctx.isBusy &&
    !ctx.isReadOnlyApp &&
    suggestedFollowups.length > 0;

  const runDurationMs =
    runSnapshot?.startedAt && runSnapshot?.finishedAt
      ? Math.max(
          0,
          new Date(runSnapshot.finishedAt).getTime() - new Date(runSnapshot.startedAt).getTime(),
        )
      : undefined;
  const durationMs = readMessageDurationMs(msg) ?? runDurationMs;

  const hasVisibleContent = normalizedParts.some((p) =>
    p.kind === 'text' ? p.text.trim().length > 0 : true,
  );
  const hasStructuredResultPart = normalizedParts.some((p) => p.kind === 'structured_result');
  const needsLegacyResultFallback =
    Boolean(msg.runId) &&
    runSnapshot?.status === 'completed' &&
    !hasStructuredResultPart &&
    Boolean(runOutputJson ?? runSnapshot?.output);

  const clarificationSpec =
    isLastAssistant && !isStreaming && !isWakeup && !linkedRunId
      ? detectClarificationPrompt(msg)
      : null;

  const handleCitationSelect = (citation: SourceCitationItem) => {
    // 始终优先使用来源自身的 runId，避免历史来源被错误定位到最新 Run
    const targetRunId = citation.runId ?? linkedRunId;
    if (!targetRunId) {
      toast.info('来源缺少执行记录标识，暂时无法定位');
      return;
    }
    if (citation.kind === 'artifact') {
      const matchedArt =
        citation.runId && citation.runId !== linkedRunId
          ? undefined
          : (runSnapshot?.artifacts ?? []).find((a) => a.artifactId === citation.targetId);
      // 引用元数据来自服务端真实产物记录；不伪造文件类型，资源缺失由侧栏展示真实状态
      const citationArtifact: ArtifactRefDto = {
        artifactId: citation.targetId,
        runId: targetRunId,
        nodeId: citation.nodeId ?? '',
        attempt: citation.attempt ?? 1,
        name: citation.label,
        mimeType: citation.mimeType ?? 'application/octet-stream',
        sizeBytes: citation.sizeBytes ?? 0,
        version: citation.version ?? (Number(citation.detail?.replace(/^v/i, '')) || 1),
      };
      ctx.onSelectArtifact(matchedArt ?? citationArtifact, targetRunId, citation.locator);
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
  const textPartsText = normalizedParts
    .filter((p): p is Extract<ConversationMessagePartDto, { kind: 'text' }> => p.kind === 'text')
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join('\n\n');
  // 整条引用只引用可见正文（文本 parts 或落库正文），不含业务卡片与操作栏
  const quoteSourceText = (textPartsText || msg.content || '').trim();

  return (
    <div
      data-testid={
        msg.runId
          ? `assistant-workflow-msg-${msg.runId}`
          : isWakeup
            ? 'wakeup-summary-msg'
            : 'main-agent-msg'
      }
      // 默认排除整个消息区域；仅内部文本正文标记为可选区，业务卡片/工具调用/操作栏不可引用
      data-aui-quote-selectable="false"
      className="group/msg space-y-2.5"
    >
      <div
        data-testid="assistant-identity-header"
        className="flex flex-nowrap items-center justify-between gap-2"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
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
          {runSnapshot && runSnapshot.status !== 'completed' && !isWakeup && (
            <StatusBadge status={runSnapshot.status} />
          )}
        </div>
      </div>

      {(isStreaming || sawStreaming) && (() => {
        const runningTool = normalizedParts.find(
          (p): p is Extract<ConversationMessagePartDto, { kind: 'tool_call' }> =>
            p.kind === 'tool_call' && p.status === 'running',
        );
        const hasVisibleText = normalizedParts.some(
          (p) => p.kind === 'text' && p.text.trim().length > 0,
        );
        const stageLabel = isStreaming
          ? runningTool
            ? '正在调用工具'
            : hasVisibleText
              ? '正在生成回答'
              : '正在思考'
          : '已完成';
        const stageDetail = runningTool
          ? formatToolDisplayName(runningTool.toolName)
          : '协同处理中...';
        return (
          <div
            data-testid="agent-live-status"
            className="inline-flex flex-wrap items-center gap-1.5 py-0.5 text-xs text-[var(--muted-foreground)]"
          >
            <TextMorph
              as="span"
              className={cn(
                'text-xs font-medium',
                isStreaming ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]',
              )}
            >
              {stageLabel}
            </TextMorph>
            {isStreaming && (
              <TextShimmer as="span" className="text-[11px]">
                {stageDetail}
              </TextShimmer>
            )}
            <ElapsedTimerChip
              startedAt={msg.createdAt}
              active={isStreaming}
              finalDurationMs={durationMs}
            />
          </div>
        );
      })()}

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
          onAskCitation={ctx.onAskCitation}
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
      ) : null}

      {needsLegacyResultFallback && msg.runId && (
        <BusinessResultCard
          output={runOutputJson ?? runSnapshot?.output ?? null}
          dsl={resolvedDsl}
          runId={msg.runId}
          artifacts={runSnapshot?.artifacts ?? []}
          onSelectArtifact={(art) => ctx.onSelectArtifact(art, msg.runId!)}
          onDownloadArtifact={(art) => ctx.onDownloadArtifact(art, msg.runId!)}
          onSelectCitation={handleCitationSelect}
          onOpenTopology={ctx.onOpenTopology}
        />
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
            onClick={() => void ctx.onRefreshConversation?.()}
          >
            刷新最新状态
          </Button>
        </div>
      )}

      {!isStreaming && (
        <MessageActionBar
          exportText={text}
          exportFilenamePrefix={ctx.applicationName}
          createdAt={msg.createdAt}
          durationMs={durationMs}
          onQuote={
            quoteSourceText && !ctx.isReadOnlyApp
              ? () => ctx.onQuoteMessage({ text: quoteSourceText, messageId: msgId })
              : undefined
          }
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

      {canShowFollowups && (
        <SuggestedFollowups
          followups={suggestedFollowups}
          disabled={ctx.isBusy}
          onSelect={ctx.onSuggestedFollowup}
        />
      )}
    </div>
  );
});

export function AssistantMessageRow() {
  const ctx = useContext(ConversationWorkspaceContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg) return null;
  return (
    <MessagePrimitive.Root
      className="w-full max-w-full sm:max-w-[94%]"
      data-aui-quote-selectable="false"
    >
      <MessagePrimitive.Parts
        components={{
          Text: OrderedAssistantContent,
        }}
      />
    </MessagePrimitive.Root>
  );
}
