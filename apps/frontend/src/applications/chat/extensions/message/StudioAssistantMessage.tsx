import { createContext, memo, useContext } from 'react';
import {
  MessagePrimitive,
  useAuiState,
  type TextMessagePartProps,
  type ToolCallMessagePartProps,
} from '@assistant-ui/react';
import { AlertTriangle, LoaderCircleIcon, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import {
  resolveEntityStatusMeta,
  sanitizeSuggestedFollowups,
  type ArtifactRefDto,
  type ConversationMessagePartDto,
  type MessageDto,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  citationPartToSourceItem,
  detectClarificationPrompt,
  filterReferencedCitations,
  formatToolDisplayName,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import { ClarificationPromptCard } from '@/components/blocks/ai-elements/ClarificationPromptCard';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { MessageActionBar } from '@/components/blocks/ai-elements/MessageActionBar';
import { ResourceReferenceStrip } from '@/components/blocks/ai-elements/ResourceReferenceChip';
import { ToolActivityGroup } from '@/components/blocks/ai-elements/ToolCallCard';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogImage,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from '@/components/ui/upstream/motion-primitives/morphing-dialog';
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/upstream/trace';
import { extractBusinessCopyText } from '@/features/conversation/AgentReportCard';
import { BusinessResultCard } from '@/features/conversation/activity/BusinessResultCard';
import {
  normalizeMessageParts,
  readMessageDurationMs,
  readMessageFeedback,
} from '@/features/conversation/conversation-helpers';
import { AgentReportCard } from '@/features/conversation/AgentReportCard';
import { SuggestedFollowups } from '@/features/conversation/SuggestedFollowups';
import { useElapsedSeconds } from '@/hooks/useElapsedTimer';
import { useRunData } from '@/hooks/useRunStream';
import { StudioMessageContext, type StudioMessageContextValue } from './MessageContext';

interface ActiveAssistantMeta {
  msg: MessageDto;
  normalizedParts: ConversationMessagePartDto[];
  ctx: StudioMessageContextValue;
  linkedRunId: string | null;
  resolvedDsl: WorkflowDSL | null;
  isStreaming: boolean;
  onSelectCitation: (citation: SourceCitationItem) => void;
}

const ActiveAssistantContext = createContext<ActiveAssistantMeta | null>(null);

function LiveStatusWithElapsed({
  stageLabel,
  stageDetail,
  startedAt,
  finalDurationMs,
}: {
  stageLabel: string;
  stageDetail?: string;
  startedAt?: string | null;
  finalDurationMs?: number | null;
}) {
  const elapsed = useElapsedSeconds(startedAt, true, finalDurationMs);
  const elapsedText = elapsed.hasValue
    ? elapsed.minutes > 0
      ? `${elapsed.minutes}m${String(elapsed.seconds).padStart(2, '0')}s`
      : `${elapsed.seconds}s`
    : null;
  return (
    <Trace className="gap-1.5">
      <TraceLine status="running">
        <TraceIcon>
          <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
        </TraceIcon>
        <TraceTitle>{stageDetail ? `${stageLabel} · ${stageDetail}` : stageLabel}</TraceTitle>
        {elapsedText && <TraceDescription>{elapsedText}</TraceDescription>}
      </TraceLine>
    </Trace>
  );
}

const StudioTextPart = memo(function StudioTextPart({ text }: TextMessagePartProps) {
  const meta = useContext(ActiveAssistantContext);
  if (!text.trim()) return null;
  return (
    <div data-aui-quote-selectable="true" className="select-text">
      <MarkdownContent
        content={text}
        variant="chat"
        isAnimating={meta?.isStreaming ?? false}
      />
    </div>
  );
});

const StudioToolPart = memo(function StudioToolPart(part: ToolCallMessagePartProps) {
  const meta = useContext(ActiveAssistantContext);
  const rawTool = meta?.normalizedParts.find(
    (p): p is Extract<ConversationMessagePartDto, { kind: 'tool_call' }> =>
      p.kind === 'tool_call' && p.callId === part.toolCallId,
  );
  const status: 'running' | 'completed' | 'failed' = rawTool
    ? rawTool.status
    : part.isError
      ? 'failed'
      : part.result !== undefined
        ? 'completed'
        : 'running';
  return (
    <ToolActivityGroup
      tools={[
        {
          callId: part.toolCallId,
          toolName: part.toolName,
          status,
          summary: rawTool?.summary,
          error: rawTool?.error,
          durationMs: rawTool?.durationMs,
          args: (rawTool?.args ?? part.args) as Record<string, unknown>,
          result: rawTool?.result ?? part.result,
        },
      ]}
      mode="business"
    />
  );
});

const StudioImagePart = memo(function StudioImagePart({
  image,
  alt,
}: {
  image: string;
  alt?: string;
}) {
  const title = alt ?? '图片预览';
  return (
    <figure className="inline-block max-w-full space-y-1">
      <MorphingDialog
        transition={{
          type: 'spring',
          bounce: 0.05,
          duration: 0.3,
        }}
      >
        <MorphingDialogTrigger className="block overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)] transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
          <MorphingDialogImage
            src={image}
            alt={title}
            className="max-h-64 max-w-full object-contain"
          />
        </MorphingDialogTrigger>
        <MorphingDialogContainer>
          <MorphingDialogContent className="relative flex max-h-[90vh] max-w-3xl flex-col rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xl">
            <MorphingDialogTitle className="pr-8 text-sm font-semibold text-[var(--foreground)]">
              {title}
            </MorphingDialogTitle>
            <div className="mt-3 min-h-0 flex-1 overflow-auto">
              <MorphingDialogImage
                src={image}
                alt={title}
                className="mx-auto max-h-[75vh] max-w-full rounded-md object-contain"
              />
            </div>
            <MorphingDialogClose />
          </MorphingDialogContent>
        </MorphingDialogContainer>
      </MorphingDialog>
    </figure>
  );
});

const StudioDataPart = memo(function StudioDataPart({
  name,
  data,
}: {
  name: string;
  data: unknown;
}) {
  const meta = useContext(ActiveAssistantContext);
  if (!meta) return null;
  const { msg, ctx, linkedRunId, resolvedDsl } = meta;
  const part = data as unknown as ConversationMessagePartDto;

  if (name === 'workflow_call' && part.kind === 'workflow_call') {
    return (
      <AgentReportCard
        applicationName={ctx.applicationName}
        applicationAvatar={ctx.applicationAvatar}
        workflowName={part.workflowName}
        agentCatalog={ctx.agentCatalog}
        messageId={msg.id}
        runId={part.runId}
        dsl={part.runId === ctx.activeRunId ? ctx.streamDsl : null}
        fallbackContent={msg.content}
        createdAt={msg.createdAt}
        isActiveRun={part.runId === ctx.activeRunId}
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
    );
  }

  if (name === 'structured_result' && part.kind === 'structured_result') {
    const targetRunId = part.runId ?? linkedRunId ?? '';
    return (
      <BusinessResultCard
        output={part.output}
        dsl={resolvedDsl}
        runId={targetRunId}
        onSelectArtifact={(art) => ctx.onSelectArtifact(art, art.runId || targetRunId)}
        onDownloadArtifact={(art) => ctx.onDownloadArtifact(art, art.runId || targetRunId)}
        onSelectCitation={meta.onSelectCitation}
        onOpenTopology={ctx.onOpenTopology}
      />
    );
  }

  if (name === 'business_entity' && part.kind === 'business_entity') {
    const statusMeta = resolveEntityStatusMeta(part.status);
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--foreground)]">{part.title}</span>
          <Badge variant="outline">{part.statusLabel ?? statusMeta.label}</Badge>
        </div>
        {part.fields && part.fields.length > 0 && (
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
            {part.fields.map((f, idx) => (
              <div key={`${f.label}-${idx}`} className="min-w-0">
                <dt className="text-[10px] text-[var(--muted-foreground)]">{f.label}</dt>
                <dd className="truncate text-[var(--foreground)]">{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    );
  }

  if (name === 'artifact' && part.kind === 'artifact') {
    const targetRunId = part.runId ?? linkedRunId ?? '';
    const ref: ArtifactRefDto = {
      artifactId: part.artifactId,
      runId: targetRunId,
      nodeId: '',
      attempt: 1,
      name: part.name,
      mimeType: part.mimeType,
      sizeBytes: part.sizeBytes,
      version: part.version,
    };
    return (
      <div onClick={(e) => e.stopPropagation()}>
        <AttachmentItem
          name={part.name}
          mimeType={part.mimeType}
          sizeBytes={part.sizeBytes}
          version={part.version}
          data-testid={`result-artifact-${part.artifactId}`}
          onPreview={() => ctx.onSelectArtifact(ref, targetRunId)}
          onDownload={() => ctx.onDownloadArtifact(ref, targetRunId)}
        />
      </div>
    );
  }

  if (name === 'error' && part.kind === 'error') {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 p-3 text-xs text-[var(--destructive)]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-medium">{part.message}</div>
          {part.code && <div className="font-mono text-[11px] opacity-80">{part.code}</div>}
        </div>
      </div>
    );
  }

  // citation parts are aggregated in ResourceReferenceStrip at the bottom of the message
  return null;
});

const StudioAssistantMessageInner = memo(function StudioAssistantMessageInner({
  msgId,
  msg,
  ctx,
}: {
  msgId: string;
  msg: MessageDto;
  ctx: StudioMessageContextValue;
}) {
  const linkedRunId =
    msg.runId ?? (typeof msg.metadata?.sourceRunId === 'string' ? msg.metadata.sourceRunId : null);
  const runData = useRunData(linkedRunId);
  const runSnapshot = runData.snapshot;
  const runOutputJson = runData.runRecord?.outputJson ?? null;
  const resolvedDsl =
    (linkedRunId && linkedRunId === ctx.activeRunId ? ctx.streamDsl : null) ??
    runData.dsl ??
    null;

  const isLastAssistant = msgId === ctx.lastAssistantMessageId;
  const normalizedParts = normalizeMessageParts(msg, resolvedDsl?.meta.name);
  const status = typeof msg.metadata?.status === 'string' ? msg.metadata.status : 'completed';
  const isStreaming = status === 'streaming';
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

  const textPartsText = normalizedParts
    .filter((p): p is Extract<ConversationMessagePartDto, { kind: 'text' }> => p.kind === 'text')
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join('\n\n');
  const quoteSourceText = (textPartsText || msg.content || '').trim();

  // Independent copy projection (never pollutes displayed message parts)
  const businessCopy = linkedRunId
    ? extractBusinessCopyText(runOutputJson, runSnapshot, msg.content, resolvedDsl)
    : '';
  const copyExportText =
    businessCopy && businessCopy !== textPartsText && businessCopy !== msg.content
      ? [textPartsText, businessCopy].filter(Boolean).join('\n\n')
      : businessCopy || textPartsText || msg.content;

  const citationItems = normalizedParts
    .filter(
      (p): p is Extract<ConversationMessagePartDto, { kind: 'citation' }> => p.kind === 'citation',
    )
    .map((p, idx) => citationPartToSourceItem(p, idx + 1));
  const referencedCitations = filterReferencedCitations(
    normalizedParts
      .filter((p): p is Extract<ConversationMessagePartDto, { kind: 'text' }> => p.kind === 'text')
      .map((p) => p.text),
    citationItems,
  );
  const visibleCitations = referencedCitations.length > 0 ? referencedCitations : citationItems;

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

  return (
    <ActiveAssistantContext.Provider
      value={{
        msg,
        normalizedParts,
        ctx,
        linkedRunId,
        resolvedDsl,
        isStreaming,
        onSelectCitation: handleCitationSelect,
      }}
    >
      <div
        data-testid={
          msg.runId
            ? `assistant-workflow-msg-${msg.runId}`
            : isWakeup
              ? 'wakeup-summary-msg'
              : 'main-agent-msg'
        }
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

        {isStreaming &&
          (() => {
            const runningTool = normalizedParts.find(
              (p): p is Extract<ConversationMessagePartDto, { kind: 'tool_call' }> =>
                p.kind === 'tool_call' && p.status === 'running',
            );
            const hasVisibleText = normalizedParts.some(
              (p) => p.kind === 'text' && p.text.trim().length > 0,
            );
            const hasWorkflowPart = normalizedParts.some((p) => p.kind === 'workflow_call');
            if (hasVisibleText || hasWorkflowPart) return null;
            const stageLabel = runningTool ? '正在调用工具' : '正在思考';
            const stageDetail = runningTool ? formatToolDisplayName(runningTool.toolName) : '';
            return <LiveStatusWithElapsed stageLabel={stageLabel} stageDetail={stageDetail} />;
          })()}

        <div className="space-y-2.5">
          <MessagePrimitive.Parts>
            {({ part }) => {
              if (part.type === 'text') {
                return <StudioTextPart {...part} />;
              }
              if (part.type === 'tool-call') {
                return <StudioToolPart {...part} />;
              }
              if (part.type === 'image') {
                return <StudioImagePart image={part.image} />;
              }
              if (part.type === 'data') {
                return <StudioDataPart name={part.name} data={part.data} />;
              }
              return null;
            }}
          </MessagePrimitive.Parts>
        </div>

        {msg.attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {msg.attachments.map((att) => (
              <button
                key={att.id}
                type="button"
                data-testid={`assistant-attachment-${att.id}`}
                onClick={() => ctx.onOpenAttachmentTab(att)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--accent)]"
              >
                <Paperclip className="h-3 w-3 text-[var(--muted-foreground)]" />
                <span className="max-w-[200px] truncate">{att.name}</span>
              </button>
            ))}
          </div>
        )}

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

        {visibleCitations.length > 0 && (
          <ResourceReferenceStrip
            citations={visibleCitations}
            collapsible
            defaultOpen={false}
            onSelect={handleCitationSelect}
            onAskCitation={ctx.onAskCitation}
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
            exportText={copyExportText}
            preferExportText={Boolean(linkedRunId && businessCopy)}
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
    </ActiveAssistantContext.Provider>
  );
});

export function StudioAssistantMessage() {
  const ctx = useContext(StudioMessageContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!ctx || !msg) return null;

  return (
    <MessagePrimitive.Root
      data-message-id={msgId}
      className="w-full max-w-full sm:max-w-[94%]"
      data-aui-quote-selectable="false"
    >
      <StudioAssistantMessageInner msgId={msgId} msg={msg} ctx={ctx} />
    </MessagePrimitive.Root>
  );
}
