import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  resolveEntityStatusMeta,
  type ArtifactRefDto,
  type ConversationMessagePartDto,
} from '@studio/contracts';
import type { VariableDef, WorkflowDSL } from '@studio/workflow-dsl';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogDescription,
  MorphingDialogImage,
  MorphingDialogSubtitle,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from '@/components/motion-primitives/morphing-dialog';
import { BusinessResultCard } from '@/features/conversation/activity/BusinessResultCard';
import { filterReferencedCitations, type SourceCitationItem } from './chat-utils';
import { MarkdownContent } from './MarkdownContent';
import { ResourceReferenceStrip } from './ResourceReferenceChip';
import { ToolActivityGroup, type UnifiedToolCallItem } from './ToolCallCard';

export type ContentSurface = 'reading' | 'compact' | 'debug' | 'diagnostic';

export interface MessagePartRendererProps {
  parts: ConversationMessagePartDto[];
  /** 四套展示语境：reading（主对话）/ compact（子 Agent）/ debug（Sandbox Playground）/ diagnostic（Inspector） */
  surface?: ContentSurface;
  /** 兼容旧调用方的展示模式参数（当未传 surface 时生效） */
  mode?: 'business' | 'diagnostic';
  isStreaming?: boolean;
  runId?: string | null;
  dsl?: WorkflowDSL | null;
  outputSchema?: VariableDef[];
  compactResult?: boolean;
  hideStructuredHeadline?: boolean;
  collapsibleCitations?: boolean;
  onSelectArtifact?: (artifact: ArtifactRefDto) => void;
  onDownloadArtifact?: (artifact: ArtifactRefDto) => void;
  onSelectCitation?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
  onRetryError?: (partId?: string) => void;
  renderWorkflowCall?: (
    part: Extract<ConversationMessagePartDto, { kind: 'workflow_call' }>,
  ) => ReactNode;
}

function ArtifactDeliverableGroup({
  artifacts,
  compact,
  onSelectArtifact,
  onDownloadArtifact,
}: {
  artifacts: Array<Extract<ConversationMessagePartDto, { kind: 'artifact' }>>;
  compact: boolean;
  onSelectArtifact?: (artifact: ArtifactRefDto) => void;
  onDownloadArtifact?: (artifact: ArtifactRefDto) => void;
}) {
  const [showOthers, setShowOthers] = useState(false);
  if (artifacts.length === 0) return null;

  const primary = artifacts[artifacts.length - 1]!;
  const others = artifacts.slice(0, -1);
  const toRef = (p: Extract<ConversationMessagePartDto, { kind: 'artifact' }>): ArtifactRefDto => ({
    artifactId: p.artifactId,
    runId: p.runId ?? '',
    nodeId: '',
    attempt: 1,
    name: p.name,
    mimeType: p.mimeType,
    sizeBytes: p.sizeBytes,
    version: p.version,
  });

  return (
    <div onClick={(e) => e.stopPropagation()} className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <AttachmentItem
          compact={compact}
          name={primary.name}
          mimeType={primary.mimeType}
          sizeBytes={primary.sizeBytes}
          version={primary.version}
          data-testid={`result-artifact-${primary.artifactId}`}
          onPreview={() => onSelectArtifact?.(toRef(primary))}
          onDownload={onDownloadArtifact ? () => onDownloadArtifact(toRef(primary)) : undefined}
        />
      </div>
      {others.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowOthers((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            {showOthers ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            查看其余 {others.length} 个过程产物
          </button>
          {showOthers && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {others.map((p) => (
                <AttachmentItem
                  key={p.artifactId}
                  compact
                  name={p.name}
                  mimeType={p.mimeType}
                  sizeBytes={p.sizeBytes}
                  version={p.version}
                  data-testid={`result-artifact-${p.artifactId}`}
                  onPreview={() => onSelectArtifact?.(toRef(p))}
                  onDownload={onDownloadArtifact ? () => onDownloadArtifact(toRef(p)) : undefined}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ImageContentBlock({
  part,
}: {
  part: Extract<ConversationMessagePartDto, { kind: 'image' }>;
}) {
  const title = part.caption ?? part.alt ?? '图片预览';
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
            src={part.url}
            alt={part.alt ?? part.caption ?? 'AI 内容图片'}
            className="max-h-64 max-w-full object-contain"
          />
        </MorphingDialogTrigger>
        <MorphingDialogContainer>
          <MorphingDialogContent className="relative flex max-h-[90vh] max-w-3xl flex-col rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xl">
            <MorphingDialogTitle className="pr-8 text-sm font-semibold text-[var(--foreground)]">
              {title}
            </MorphingDialogTitle>
            <MorphingDialogSubtitle className="text-[11px] text-[var(--muted-foreground)]">
              点击遮罩或按 ESC 关闭预览
            </MorphingDialogSubtitle>
            <MorphingDialogDescription
              disableLayoutAnimation
              className="mt-3 flex max-h-[72vh] items-center justify-center overflow-auto"
            >
              <MorphingDialogImage
                src={part.url}
                alt={part.alt ?? part.caption ?? '图片预览'}
                className="max-h-[68vh] max-w-full rounded-md object-contain"
              />
            </MorphingDialogDescription>
            <MorphingDialogClose className="top-3 right-3 rounded-md p-1 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--foreground)]" />
          </MorphingDialogContent>
        </MorphingDialogContainer>
      </MorphingDialog>
      {part.caption && (
        <figcaption className="text-[11px] text-[var(--muted-foreground)]">
          {part.caption}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * 统一有序 Message Parts 渲染器（四面收敛）：
 * 主对话（reading）、子 Agent 协作步骤（compact）、Sandbox Playground（debug）与执行详情（diagnostic）
 * 共享同一套富内容块渲染管线：
 * text / tool_call / workflow_call / structured_result / business_entity / artifact / image / error / citation
 */
export function MessagePartRenderer({
  parts,
  surface,
  mode,
  isStreaming = false,
  runId,
  dsl,
  outputSchema,
  compactResult,
  hideStructuredHeadline = false,
  collapsibleCitations = false,
  onSelectArtifact,
  onDownloadArtifact,
  onSelectCitation,
  onOpenTopology,
  onAskCitation,
  onRetryError,
  renderWorkflowCall,
}: MessagePartRendererProps) {
  const [hoveredCitationIndex, setHoveredCitationIndex] = useState<number | null>(null);
  if (parts.length === 0) return null;

  const effectiveMode: 'business' | 'diagnostic' =
    surface === 'debug' || surface === 'diagnostic'
      ? 'diagnostic'
      : (mode ?? 'business');
  const effectiveCompact =
    compactResult ?? (surface === 'compact');

  const citationParts: SourceCitationItem[] = [];
  const workflowCallIds = new Set<string>();
  const artifactParts: Array<Extract<ConversationMessagePartDto, { kind: 'artifact' }>> = [];
  type RenderNode =
    | { kind: 'part'; key: string; part: ConversationMessagePartDto; idx: number }
    | { kind: 'tool_group'; key: string; tools: UnifiedToolCallItem[] };
  const renderedNodes: RenderNode[] = [];

  const hasPrimaryTextPart = parts.some(
    (p) => p.kind === 'text' && p.phase !== 'fallback_summary' && p.text.trim().length > 0,
  );

  for (const part of parts) {
    if (part.kind === 'workflow_call' && part.callId) {
      workflowCallIds.add(part.callId);
    }
  }

  let firstArtifactAnchorAdded = false;

  parts.forEach((part, idx) => {
    if (part.kind === 'citation') {
      citationParts.push({
        id: part.id,
        index: citationParts.length + 1,
        kind: part.refType,
        label: part.label,
        detail: part.detail,
        targetId:
          part.refType === 'artifact'
            ? (part.artifactId ?? part.id)
            : part.refType === 'execution'
              ? (part.nodeId ?? part.id)
              : (part.entityId ?? part.id),
        runId: part.runId,
        attempt: part.attempt,
        invocationId: part.invocationId,
        nodeLabel: part.nodeLabel,
        round: part.round,
        dataRevision: part.dataRevision,
        excerpt: part.excerpt,
        metrics: part.metrics
          ? Object.entries(part.metrics).map(([label, value]) => ({ label, value }))
          : undefined,
        entityType: part.entityType,
        nodeId: part.nodeId,
        mimeType: part.mimeType,
        sizeBytes: part.sizeBytes,
        version: part.version,
        locator: part.locator,
        payload: part.payload,
      });
    } else if (part.kind === 'artifact') {
      artifactParts.push(part);
      if (!firstArtifactAnchorAdded) {
        firstArtifactAnchorAdded = true;
        renderedNodes.push({ kind: 'part', key: `artifact-group-${part.artifactId}`, part, idx });
      }
    } else if (part.kind === 'workflow_call') {
      if (renderWorkflowCall) {
        renderedNodes.push({ kind: 'part', key: `wf-${part.runId}-${idx}`, part, idx });
      }
    } else if (
      part.kind === 'tool_call' &&
      effectiveMode === 'business' &&
      workflowCallIds.has(part.callId)
    ) {
      // 业务视图中 workflow_call 卡片已承载工作流启动状态，避免重复展示底层 start_workflow 工具条
    } else if (part.kind === 'text' && part.phase === 'fallback_summary' && hasPrimaryTextPart) {
      // 存在有效主文本时自动跳过兜底摘要，消除双重渲染
    } else if (part.kind === 'tool_call') {
      const item: UnifiedToolCallItem = {
        callId: part.callId,
        toolName: part.toolName,
        status: part.status,
        summary: part.summary,
        durationMs: part.durationMs,
        connectorId: part.connectorId,
        args: part.args,
        result: part.result,
        error: part.error,
      };
      const prev = renderedNodes[renderedNodes.length - 1];
      if (prev && prev.kind === 'tool_group') {
        prev.tools.push(item);
      } else {
        renderedNodes.push({ kind: 'tool_group', key: `tool-group-${part.callId}`, tools: [item] });
      }
    } else {
      const stableId =
        'id' in part && typeof part.id === 'string' && part.id
          ? part.id
          : `${part.kind}-${idx}`;
      renderedNodes.push({ kind: 'part', key: stableId, part, idx });
    }
  });

  const lastTextIdx = renderedNodes.reduce(
    (acc, item) => (item.kind === 'part' && item.part.kind === 'text' ? item.idx : acc),
    -1,
  );
  // 只要同一消息或子 Agent 视图内已呈现非空自然语言正文，就隐藏 structured_result 的重复 headline
  const hasVisibleText = renderedNodes.some(
    (item) =>
      item.kind === 'part' && item.part.kind === 'text' && item.part.text.trim().length > 0,
  );
  const shouldHideHeadline = hideStructuredHeadline || hasVisibleText;

  const handleDownloadCitationArtifact = onDownloadArtifact
    ? (citation: SourceCitationItem) => {
        if (citation.kind !== 'artifact') return;
        onDownloadArtifact({
          artifactId: citation.targetId,
          runId: citation.runId ?? '',
          nodeId: '',
          attempt: citation.attempt ?? 1,
          name: citation.label,
          mimeType: citation.mimeType ?? 'application/octet-stream',
          sizeBytes: citation.sizeBytes ?? 0,
          version: citation.version ?? 1,
        });
      }
    : undefined;

  const orderedNodes =
    effectiveMode === 'business'
      ? [
          ...renderedNodes.filter(
            (n) => n.kind === 'tool_group' || (n.kind === 'part' && n.part.kind === 'workflow_call'),
          ),
          ...renderedNodes.filter(
            (n) =>
              n.kind === 'part' &&
              n.part.kind !== 'workflow_call' &&
              n.part.kind !== 'artifact',
          ),
          ...renderedNodes.filter((n) => n.kind === 'part' && n.part.kind === 'artifact'),
        ]
      : renderedNodes;

  return (
    <div className={effectiveCompact ? 'min-w-0 space-y-2' : 'min-w-0 space-y-3.5'}>
      {orderedNodes.map((node) => {
        if (node.kind === 'tool_group') {
          return <ToolActivityGroup key={node.key} tools={node.tools} mode={effectiveMode} />;
        }
        const { key, part, idx } = node;
        if (part.kind === 'text') {
          if (!part.text.trim()) return null;
          const isConclusion = !effectiveCompact && part.phase === 'conclusion';
          return (
            <div
              key={key}
              // 仅已完成的自然语言正文可被划选引用；流式变化中的内容不建立固定引用
              data-aui-quote-selectable={isStreaming ? undefined : ''}
              className={isConclusion ? 'pt-0.5' : undefined}
            >
              <MarkdownContent
                content={part.text}
                isAnimating={isStreaming && idx === lastTextIdx}
                citations={citationParts.length > 0 ? citationParts : undefined}
                hoveredCitationIndex={hoveredCitationIndex}
                onHoverCitation={setHoveredCitationIndex}
                leadConclusion={isConclusion}
                onSelectCitation={onSelectCitation}
                onDownloadArtifact={handleDownloadCitationArtifact}
                onOpenTopology={onOpenTopology}
                onAskCitation={onAskCitation}
              />
            </div>
          );
        }

        if (part.kind === 'workflow_call' && renderWorkflowCall) {
          return <div key={key}>{renderWorkflowCall(part)}</div>;
        }

        if (part.kind === 'artifact') {
          return (
            <ArtifactDeliverableGroup
              key={key}
              artifacts={artifactParts}
              compact={effectiveCompact}
              onSelectArtifact={onSelectArtifact}
              onDownloadArtifact={onDownloadArtifact}
            />
          );
        }

        if (part.kind === 'business_entity') {
          const statusMeta = part.status ? resolveEntityStatusMeta(part.status) : null;
          const badgeTone = part.statusTone ?? statusMeta?.tone ?? 'default';
          const badgeLabel = part.statusLabel ?? statusMeta?.label ?? part.status;
          return (
            <div
              key={key}
              data-testid={`business-entity-${part.entityId}`}
              className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)]/25 px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <span className="font-mono font-semibold text-[var(--foreground)]">
                    {part.entityId}
                  </span>
                  <span className="truncate text-[var(--muted-foreground)]">{part.title}</span>
                </div>
                {badgeLabel && (
                  <Badge variant={badgeTone} className="shrink-0">
                    {badgeLabel}
                  </Badge>
                )}
              </div>
              {part.fields && part.fields.length > 0 && (
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1 border-t border-[var(--border)]/60 pt-1.5 sm:grid-cols-2">
                  {part.fields.map((f) => (
                    <div
                      key={`${f.label}:${f.value}`}
                      className="flex items-baseline justify-between gap-2 text-[11px]"
                    >
                      <dt className="shrink-0 text-[var(--muted-foreground)]">{f.label}</dt>
                      <dd className="min-w-0 truncate text-right font-medium tabular-nums text-[var(--foreground)]">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          );
        }

        if (part.kind === 'image') {
          return <ImageContentBlock key={key} part={part} />;
        }

        if (part.kind === 'error') {
          return (
            <div
              key={key}
              role="alert"
              data-testid="content-block-error"
              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0 space-y-0.5">
                  <p className="break-words font-medium [overflow-wrap:anywhere]">{part.message}</p>
                  {part.code && (
                    <p className="font-mono text-[10px] opacity-80">错误码: {part.code}</p>
                  )}
                </div>
              </div>
              {part.recoverable && onRetryError && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRetryError(part.id)}
                  className="h-6 shrink-0 gap-1 px-2 text-[11px] text-[var(--destructive)] hover:bg-[var(--destructive)]/15"
                >
                  <RefreshCw className="h-3 w-3" />
                  重试
                </Button>
              )}
            </div>
          );
        }

        if (part.kind === 'structured_result') {
          const resultSurface =
            surface === 'diagnostic' || surface === 'debug'
              ? 'diagnostic'
              : effectiveCompact
                ? 'compact'
                : 'reading';
          return (
            <BusinessResultCard
              key={key}
              output={part.output}
              dsl={dsl}
              runId={runId}
              outputSchema={outputSchema}
              surface={resultSurface}
              hideHeadline={shouldHideHeadline}
              compact={effectiveCompact}
              testId="part-structured-result"
              onSelectArtifact={onSelectArtifact}
              onDownloadArtifact={onDownloadArtifact}
              onSelectCitation={onSelectCitation}
              onOpenTopology={onOpenTopology}
            />
          );
        }

        return null;
      })}

      {(() => {
        const visibleTexts = renderedNodes
          .filter(
            (n): n is { kind: 'part'; key: string; part: Extract<ConversationMessagePartDto, { kind: 'text' }>; idx: number } =>
              n.kind === 'part' && n.part.kind === 'text',
          )
          .map((n) => n.part.text);
        const referencedCitations =
          surface === 'diagnostic' || surface === 'debug'
            ? citationParts
            : filterReferencedCitations(visibleTexts, citationParts);
        // 服务端依据真实执行记录生成的来源引用即使正文未写 [n] 也必须可核验，避免证据被隐藏
        const visibleCitations =
          referencedCitations.length > 0 ? referencedCitations : citationParts;
        if (visibleCitations.length === 0) return null;
        return (
          <ResourceReferenceStrip
            citations={visibleCitations}
            title="来源与依据"
            collapsible={collapsibleCitations}
            defaultOpen={!collapsibleCitations}
            hoveredCitationIndex={hoveredCitationIndex}
            onHoverCitation={setHoveredCitationIndex}
            onSelect={onSelectCitation}
            onDownloadArtifact={handleDownloadCitationArtifact}
            onOpenTopology={onOpenTopology}
            onAskCitation={onAskCitation}
          />
        );
      })()}
    </div>
  );
}
