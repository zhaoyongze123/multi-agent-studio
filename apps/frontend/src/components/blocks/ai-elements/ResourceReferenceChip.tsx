import { useState } from 'react';
import {
  Bot,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitBranch,
  Hash,
  MapPin,
  MessageCircle,
  Paperclip,
  ShieldCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from '@/components/ui/upstream/motion-primitives/morphing-popover';
import { formatFileSize } from '@/lib/format-time';
import { cn } from '@/lib/utils';
import { formatCitationLocator, type SourceCitationItem } from './chat-utils';

export interface ResourceReferenceChipProps {
  citation: SourceCitationItem;
  highlighted?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  onSelect?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
  showIndex?: boolean;
}

const ENTITY_FIELD_LABELS: Record<string, string> = {
  approvalId: '审批单号',
  batchId: '批次号',
  status: '当前状态',
  shippedQty: '实发数量',
  billedQty: '开票数量',
  discrepancyRate: '差异率',
  passed: '核验结论',
};

function formatPayloadValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? '通过' : '未通过';
  if (typeof value === 'number') return value.toLocaleString('zh-CN');
  if (typeof value === 'string') return value;
  return String(value ?? '');
}

function getCitationMeta(citation: SourceCitationItem) {
  const Icon =
    citation.kind === 'artifact'
      ? FileText
      : citation.kind === 'attachment'
        ? Paperclip
        : citation.kind === 'entity'
          ? citation.entityType === 'approval'
            ? ShieldCheck
            : Hash
          : Bot;

  const kindLabel =
    citation.kind === 'artifact'
      ? '产物文件'
      : citation.kind === 'attachment'
        ? '会话附件'
        : citation.kind === 'entity'
          ? citation.entityType === 'approval'
            ? '审批业务对象'
            : '业务单据对象'
          : '执行轮次依据';

  return { Icon, kindLabel };
}

function CitationPopoverBody({
  citation,
  onSelect,
  onDownloadArtifact,
  onOpenTopology,
  onAskCitation,
}: {
  citation: SourceCitationItem;
  onSelect?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
}) {
  const { Icon, kindLabel } = getCitationMeta(citation);
  const entries =
    citation.payload && Object.keys(citation.payload).length > 0
      ? Object.entries(citation.payload)
      : [];
  const sizeLabel = formatFileSize(citation.sizeBytes);
  const locatorLabel = formatCitationLocator(citation.locator);

  return (
    <div
      data-testid={`citation-popover-${citation.index}`}
      className="space-y-2.5 text-xs"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-2">
        <div className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--foreground)]">
          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
          <span className="truncate">{citation.nodeLabel ?? citation.label}</span>
        </div>
        <span className="shrink-0 text-[10px] text-[var(--muted-foreground)]">{kindLabel}</span>
      </div>

      {/* Execution precision coordinates: round / dataRevision / excerpt / metrics */}
      {(citation.kind === 'execution' || citation.kind === 'node') && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {typeof (citation.round ?? citation.attempt) === 'number' && (
              <Badge variant="info" className="px-1.5 py-0 text-[10px]">
                第 {citation.round ?? citation.attempt} 轮
              </Badge>
            )}
            {typeof citation.dataRevision === 'number' && (
              <Badge variant="default" className="px-1.5 py-0 font-mono text-[10px]">
                v{citation.dataRevision}
              </Badge>
            )}
            {citation.detail && !citation.round && (
              <span className="text-[11px] text-[var(--muted-foreground)]">{citation.detail}</span>
            )}
          </div>

          {citation.excerpt && (
            <p className="rounded-md bg-[var(--muted)]/50 px-2 py-1.5 text-[11px] leading-relaxed text-[var(--foreground)]/90">
              {citation.excerpt}
            </p>
          )}

          {citation.metrics && citation.metrics.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
              {citation.metrics.map((m) => (
                <div
                  key={`${m.label}:${m.value}`}
                  className="flex items-baseline justify-between gap-1.5 border-b border-[var(--border)]/45 py-1"
                >
                  <dt className="shrink-0 text-[10px] text-[var(--muted-foreground)]">{m.label}</dt>
                  <dd className="min-w-0 truncate text-right font-medium tabular-nums text-[var(--foreground)]">
                    {m.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {citation.invocationId && (
            <div className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
              调用标识: {citation.invocationId}
            </div>
          )}
        </div>
      )}

      {/* Business entity snapshot fields */}
      {citation.kind === 'entity' && entries.length > 0 && (
        <dl className="space-y-1.5">
          {entries.map(([key, val]) => (
            <div key={key} className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-[11px] text-[var(--muted-foreground)]">
                {ENTITY_FIELD_LABELS[key] ?? key}
              </dt>
              <dd className="min-w-0 break-words text-right font-medium tabular-nums text-[var(--foreground)] [overflow-wrap:anywhere]">
                {formatPayloadValue(val)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {/* Artifact / attachment metadata */}
      {(citation.kind === 'artifact' || citation.kind === 'attachment') && (
        <div className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
          <div className="break-all font-medium text-[var(--foreground)]">{citation.label}</div>
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            {typeof citation.version === 'number' && <span>版本 v{citation.version}</span>}
            {sizeLabel && <span>{sizeLabel}</span>}
            {citation.detail && <span>{citation.detail}</span>}
          </div>
          {locatorLabel && (
            <div
              data-testid={`citation-locator-${citation.index}`}
              className="flex items-start gap-1 rounded-md bg-[var(--muted)]/50 px-2 py-1 text-[11px] text-[var(--foreground)]/90"
            >
              <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-[var(--primary)]" />
              <span className="min-w-0 break-words">定位：{locatorLabel}</span>
            </div>
          )}
          {citation.excerpt && (
            <p className="rounded-md bg-[var(--muted)]/35 px-2 py-1.5 text-[11px] leading-relaxed text-[var(--foreground)]/85">
              {citation.excerpt}
            </p>
          )}
        </div>
      )}

      {/* Contextual action bar */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border)] pt-2">
        {onAskCitation && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={`citation-ask-${citation.index}`}
            onClick={() => onAskCitation(citation)}
            className="h-6 gap-1 px-2 text-[11px] text-[var(--primary)]"
          >
            <MessageCircle className="h-3 w-3" />
            追问此来源
          </Button>
        )}
        {(citation.kind === 'artifact' || citation.kind === 'attachment') && (
          <>
            {onDownloadArtifact && citation.kind === 'artifact' && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onDownloadArtifact(citation)}
                className="h-6 gap-1 px-2 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                <Download className="h-3 w-3" />
                下载文件
              </Button>
            )}
            {onSelect && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onSelect(citation)}
                className="h-6 gap-1 px-2 text-[11px] text-[var(--primary)]"
              >
                <Eye className="h-3 w-3" />
                预览文件
              </Button>
            )}
          </>
        )}

        {(citation.kind === 'execution' || citation.kind === 'node') && onSelect && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={`citation-jump-${citation.index}`}
            onClick={() => onSelect(citation)}
            className="h-6 gap-1 px-2 text-[11px] text-[var(--primary)]"
          >
            <ExternalLink className="h-3 w-3" />
            定位该轮执行
          </Button>
        )}

        {citation.kind === 'entity' && citation.runId && onOpenTopology && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenTopology(citation.runId!)}
            className="h-6 gap-1 px-2 text-[11px] text-[var(--primary)]"
          >
            <GitBranch className="h-3 w-3" />
            定位来源执行
            <ExternalLink className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * 超轻内联引用上标（如 1、2、3）：
 * - 极简圆角上标，不打断中文正文阅读节奏
 * - 任意引用类型（execution / entity / artifact / attachment）点击均弹出轻量精准快照 Popover，支持一键定位或预览/下载
 */
export function InlineCitationBadge({
  citation,
  highlighted = false,
  onHoverChange,
  onSelect,
  onDownloadArtifact,
  onOpenTopology,
  onAskCitation,
}: {
  citation: SourceCitationItem;
  highlighted?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  onSelect?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
}) {
  const { kindLabel } = getCitationMeta(citation);
  const badgeClass = cn(
    'mx-[2px] inline-flex h-[15px] min-w-[15px] -translate-y-[2px] cursor-pointer items-center justify-center rounded-full px-1 align-super font-mono text-[9.5px] font-medium leading-none transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
    highlighted
      ? 'bg-[var(--primary)] text-[var(--primary-foreground)] ring-2 ring-[var(--primary)]/25'
      : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)]',
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={`inline-citation-${citation.index}`}
          data-citation-kind={citation.kind}
          data-highlighted={highlighted ? 'true' : 'false'}
          onMouseEnter={() => onHoverChange?.(true)}
          onMouseLeave={() => onHoverChange?.(false)}
          onFocus={() => onHoverChange?.(true)}
          onBlur={() => onHoverChange?.(false)}
          className={badgeClass}
          aria-label={`引用 ${citation.index}：${citation.label}`}
          title={`${kindLabel} · ${citation.label}${citation.detail ? ` (${citation.detail})` : ''}`}
        >
          {citation.index}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <CitationPopoverBody
          citation={citation}
          onSelect={onSelect}
          onDownloadArtifact={onDownloadArtifact}
          onOpenTopology={onOpenTopology}
          onAskCitation={onAskCitation}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * 统一资源引用条目（用于折叠来源面板）：
 * - 统一弹出精准快照 Popover，支持定位执行轮次、查看实体字段、预览或下载产物
 */
export function ResourceReferenceChip({
  citation,
  highlighted = false,
  onHoverChange,
  onSelect,
  onDownloadArtifact,
  onOpenTopology,
  onAskCitation,
  showIndex = true,
}: ResourceReferenceChipProps) {
  const { Icon, kindLabel } = getCitationMeta(citation);

  const chipClass = cn(
    'inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] text-[var(--foreground)] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
    highlighted
      ? 'border-[var(--primary)]/60 bg-[var(--primary)]/10 shadow-xs'
      : citation.kind === 'entity'
        ? 'border-[var(--primary)]/25 bg-[var(--primary)]/[0.04] hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]'
        : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]',
  );

  return (
    <MorphingPopover>
      <MorphingPopoverTrigger className={chipClass}>
        <span
          data-testid={`citation-${citation.kind}-${citation.targetId}`}
          data-highlighted={highlighted ? 'true' : 'false'}
          onMouseEnter={() => onHoverChange?.(true)}
          onMouseLeave={() => onHoverChange?.(false)}
          onFocus={() => onHoverChange?.(true)}
          onBlur={() => onHoverChange?.(false)}
          className="inline-flex max-w-full items-center gap-1.5"
          title={
            citation.detail
              ? `${kindLabel} · ${citation.label} (${citation.detail})`
              : `${kindLabel} · ${citation.label}`
          }
        >
          {showIndex ? (
            <span
              className={cn(
                'inline-flex h-3.5 min-w-3.5 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-semibold transition-colors',
                highlighted
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                  : 'bg-[var(--muted)] text-[var(--muted-foreground)]',
              )}
            >
              {citation.index}
            </span>
          ) : null}
          <Icon className="h-3 w-3 shrink-0 text-[var(--muted-foreground)]" />
          <span className="min-w-0 truncate font-medium">{citation.label}</span>
          {citation.detail ? (
            <span className="hidden shrink-0 text-[10px] text-[var(--muted-foreground)] sm:inline">
              · {citation.detail}
            </span>
          ) : null}
        </span>
      </MorphingPopoverTrigger>
      <MorphingPopoverContent className="z-50 w-72 border-[var(--border)] bg-[var(--popover)] p-3 text-[var(--popover-foreground)] shadow-lg">
        <CitationPopoverBody
          citation={citation}
          onSelect={onSelect}
          onDownloadArtifact={onDownloadArtifact}
          onOpenTopology={onOpenTopology}
          onAskCitation={onAskCitation}
        />
      </MorphingPopoverContent>
    </MorphingPopover>
  );
}

export function ResourceReferenceStrip({
  citations,
  title = '来源与依据',
  collapsible = false,
  defaultOpen = true,
  hoveredCitationIndex = null,
  onHoverCitation,
  onSelect,
  onDownloadArtifact,
  onOpenTopology,
  onAskCitation,
  className,
}: {
  citations: SourceCitationItem[];
  title?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  hoveredCitationIndex?: number | null;
  onHoverCitation?: (index: number | null) => void;
  onSelect?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (citations.length === 0) return null;

  if (collapsible) {
    return (
      <div
        data-testid="source-citations"
        className={cn('pt-1', className)}
      >
        <button
          type="button"
          data-testid="source-citations-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <ChevronRight
            className={cn(
              'h-3 w-3 shrink-0 transition-transform duration-200',
              open && 'rotate-90',
            )}
          />
          <span>
            {title}（{citations.length}）
          </span>
        </button>
        <div
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-200 ease-[var(--ease-out-expo)]',
            open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
          )}
          aria-hidden={!open || undefined}
        >
          <div className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              {citations.map((item) => (
                <ResourceReferenceChip
                  key={item.id}
                  citation={item}
                  highlighted={hoveredCitationIndex === item.index}
                  onHoverChange={(h) => onHoverCitation?.(h ? item.index : null)}
                  onSelect={onSelect}
                  onDownloadArtifact={onDownloadArtifact}
                  onOpenTopology={onOpenTopology}
                  onAskCitation={onAskCitation}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="source-citations"
      className={cn(
        'flex flex-wrap items-center gap-1.5 border-t border-[var(--border)]/70 pt-2.5',
        className,
      )}
    >
      <span className="shrink-0 text-[11px] font-medium text-[var(--muted-foreground)]">
        {title}
      </span>
      {citations.map((item) => (
        <ResourceReferenceChip
          key={item.id}
          citation={item}
          highlighted={hoveredCitationIndex === item.index}
          onHoverChange={(h) => onHoverCitation?.(h ? item.index : null)}
          onSelect={onSelect}
          onDownloadArtifact={onDownloadArtifact}
          onOpenTopology={onOpenTopology}
          onAskCitation={onAskCitation}
        />
      ))}
    </div>
  );
}
