import { useMemo, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  ChevronDown,
  ChevronRight,
  FileBarChart2,
  FileCheck2,
  GitBranch,
  ShieldCheck,
} from 'lucide-react';
import type { ArtifactRefDto } from '@studio/contracts';
import type { PresentationSurface, VariableDef, WorkflowDSL } from '@studio/workflow-dsl';
import {
  extractChartSeries,
  filterReferencedCitations,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import { MiniBarChart } from '@/components/blocks/ai-elements/KpiMetricStrip';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { ResourceReferenceStrip } from '@/components/blocks/ai-elements/ResourceReferenceChip';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import {
  buildBusinessPresentation,
  shouldRenderHeadline,
  type BusinessBadge,
  type BusinessEntityItem,
} from '../business-presentation';

export interface BusinessResultCardProps {
  output?: Record<string, unknown> | null;
  dsl?: WorkflowDSL | null;
  artifacts?: ArtifactRefDto[];
  outputSchema?: VariableDef[];
  /** 展示面：主阅读态 reading / 子 Agent 紧凑态 compact / 诊断态 diagnostic */
  surface?: PresentationSurface;
  /** 已展示的自然语言正文，用于确定性决定是否渲染结构化 summary 兜底 */
  narrative?: string | null;
  /** 当结论正文已在外部通过有序 Message Parts 展示时，隐藏重复的 headline */
  hideHeadline?: boolean;
  citations?: SourceCitationItem[];
  compact?: boolean;
  runId?: string | null;
  testId?: string;
  onSelectArtifact?: (artifact: ArtifactRefDto) => void;
  onDownloadArtifact?: (artifact: ArtifactRefDto) => void;
  onSelectCitation?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
}

const BADGE_VARIANTS: Record<
  BusinessBadge['tone'],
  'default' | 'success' | 'warning' | 'danger' | 'info'
> = {
  default: 'default',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  info: 'info',
};

const DEFAULT_VISIBLE_STANDARD_FIELDS = 8;

function renderEntityIcon(entityType: string) {
  switch (entityType) {
    case 'approval':
      return <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--primary)]" />;
    case 'review_record':
      return <FileCheck2 className="h-4 w-4 shrink-0 text-[var(--primary)]" />;
    case 'brief_report':
      return <FileBarChart2 className="h-4 w-4 shrink-0 text-[var(--primary)]" />;
    default:
      return <Briefcase className="h-4 w-4 shrink-0 text-[var(--primary)]" />;
  }
}

function BusinessEntityStrip({
  entity,
  detailFields,
  runId,
  embedded = false,
  onOpenTopology,
}: {
  entity: BusinessEntityItem;
  detailFields: Array<{ key: string; label: string; value: string }>;
  runId?: string | null;
  embedded?: boolean;
  onOpenTopology?: (runId: string) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={`business-entity-${entity.entityId}`}
          data-entity-type={entity.entityType}
          className={cn(
            'group/entity flex w-full flex-wrap items-center justify-between gap-2.5 text-left text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            embedded
              ? 'px-4 py-2.5 hover:bg-[var(--accent)]/35 focus-visible:ring-inset'
              : 'rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 shadow-xs hover:border-[var(--primary)]/35 hover:bg-[var(--accent)]/30',
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/8">
              {renderEntityIcon(entity.entityType)}
            </span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-xs font-semibold tracking-tight text-[var(--foreground)]">
                {entity.entityId}
              </span>
              <span className="truncate text-xs text-[var(--muted-foreground)]">
                {entity.title}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {entity.status && (
              <Badge variant={BADGE_VARIANTS[entity.tone]} className="shrink-0">
                {entity.status}
              </Badge>
            )}
            <ChevronRight className="h-3.5 w-3.5 text-[var(--muted-foreground)] transition-transform duration-150 group-hover/entity:translate-x-0.5 group-hover/entity:text-[var(--foreground)]" />
          </div>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        data-testid={`business-entity-popover-${entity.entityId}`}
        className="w-80 space-y-3 p-3.5 sm:w-96"
      >
        <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-2.5">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5">
              {renderEntityIcon(entity.entityType)}
              <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                {entity.entityId}
              </span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">{entity.title}</p>
          </div>
          {entity.status && (
            <Badge variant={BADGE_VARIANTS[entity.tone]} className="shrink-0">
              {entity.status}
            </Badge>
          )}
        </div>

        {detailFields.length > 0 && (
          <dl className="space-y-1.5 text-xs">
            {detailFields.slice(0, 8).map((field) => (
              <div
                key={`entity-detail-${field.key}`}
                className="flex items-baseline justify-between gap-3 border-b border-[var(--border)]/40 pb-1 last:border-b-0"
              >
                <dt className="shrink-0 text-[var(--muted-foreground)]">{field.label}</dt>
                <dd className="min-w-0 break-words text-right font-medium tabular-nums text-[var(--foreground)]">
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
          <span className="text-[11px] text-[var(--muted-foreground)]">
            业务对象已关联当前执行记录
          </span>
          {runId && onOpenTopology && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenTopology(runId)}
              className="h-7 gap-1 px-2 text-xs"
            >
              <GitBranch className="h-3.5 w-3.5" />
              查看执行拓扑
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 统一业务结果呈现模块（纯 Schema 驱动、去过度卡片化）：
 * - 严格按 DSL presentation（importance / visibility / surfaces / thresholds / entityType / columns）分级呈现
 * - Hero Metrics（2–3 个轻量大号数字）+ 单一紧凑键值描述列表 + 多行明细表 + 通用业务对象条 + 交付产物 + 默认折叠来源
 */
export function BusinessResultCard({
  output,
  dsl,
  artifacts = [],
  outputSchema,
  surface,
  narrative,
  hideHeadline = false,
  citations = [],
  compact = false,
  runId,
  testId = 'business-result-card',
  onSelectArtifact,
  onDownloadArtifact,
  onSelectCitation,
  onOpenTopology,
}: BusinessResultCardProps) {
  const [showIntermediate, setShowIntermediate] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [showAllFields, setShowAllFields] = useState(false);
  const [hoveredCitationIndex, setHoveredCitationIndex] = useState<number | null>(null);

  const effectiveSurface: PresentationSurface = surface ?? (compact ? 'compact' : 'reading');

  const hasOutput = Boolean(output && Object.keys(output).length > 0);
  const presentation = useMemo(
    () =>
      hasOutput || artifacts.length > 0
        ? buildBusinessPresentation(output, dsl, artifacts, outputSchema, effectiveSurface)
        : null,
    [hasOutput, output, dsl, artifacts, outputSchema, effectiveSurface],
  );

  const normalizedTables = useMemo(
    () =>
      (presentation?.tables ?? []).map((tbl) => ({
        title: tbl.label,
        columns: tbl.columns.map((c) => c.label),
        rows: tbl.rows.map((row) => tbl.columns.map((c) => row[c.key] ?? '')),
      })),
    [presentation?.tables],
  );

  // 图表仅针对真实多行表格数据启用，避免为标量弹出冗余柱状图
  const chartSeries = useMemo(
    () => (compact ? null : extractChartSeries(normalizedTables, [])),
    [compact, normalizedTables],
  );

  if (!presentation) return null;

  const {
    headline,
    heroMetrics,
    standardFields,
    entities,
    sections,
    tables,
    badges,
    primaryArtifact,
    secondaryArtifacts,
  } = presentation;
  const showHeadline = !hideHeadline && shouldRenderHeadline(narrative, headline);

  const displayFields = compact ? [...heroMetrics, ...standardFields] : standardFields;
  const hasFieldOverflow = !compact && displayFields.length > DEFAULT_VISIBLE_STANDARD_FIELDS;
  const visibleFields =
    hasFieldOverflow && !showAllFields
      ? displayFields.slice(0, DEFAULT_VISIBLE_STANDARD_FIELDS)
      : displayFields;

  // 业务对象 Popover 详情字段：合并 hero + standard + detail 字段并按标签去重
  const entityDetailFields = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ key: string; label: string; value: string }> = [];
    const entityKeys = new Set<string>();
    for (const e of entities) {
      entityKeys.add(e.fieldKey);
      if (e.statusKey) entityKeys.add(e.statusKey);
    }
    const candidates = [
      ...heroMetrics,
      ...standardFields,
      ...sections.flatMap((s) => s.fields),
    ];
    for (const f of candidates) {
      if (f.rawKey && entityKeys.has(f.rawKey)) continue;
      if (seen.has(f.label)) continue;
      seen.add(f.label);
      list.push({ key: f.key, label: f.label, value: f.value });
    }
    return list;
  }, [entities, heroMetrics, standardFields, sections]);

  const referencedCitations = useMemo(
    () =>
      effectiveSurface === 'diagnostic'
        ? citations
        : filterReferencedCitations([narrative, showHeadline ? headline : null], citations),
    [effectiveSurface, citations, narrative, showHeadline, headline],
  );

  const hasVisibleContent =
    badges.length > 0 ||
    (!compact && heroMetrics.length > 0) ||
    visibleFields.length > 0 ||
    entities.length > 0 ||
    tables.length > 0 ||
    Boolean(primaryArtifact || secondaryArtifacts.length) ||
    Boolean(showHeadline && headline) ||
    referencedCitations.length > 0;
  if (!hasVisibleContent) return null;

  const embedBadgesInHero = !compact && heroMetrics.length > 0;
  const useBalancedSummaryBar = !compact && visibleFields.length > 0 && visibleFields.length <= 3;
  const hasReceiptContent =
    !compact &&
    (heroMetrics.length > 0 ||
      visibleFields.length > 0 ||
      entities.length > 0 ||
      Boolean(primaryArtifact));

  return (
    <div data-testid={testId} className={compact ? 'space-y-2' : 'space-y-3'}>
      {badges.length > 0 && !embedBadgesInHero && (
        <div className="flex flex-wrap items-center gap-1.5">
          {badges.map((badge) => (
            <Badge
              key={badge.key}
              variant={BADGE_VARIANTS[badge.tone]}
              data-testid={`business-badge-${badge.key}`}
              data-tone={badge.tone}
              title={badge.label}
            >
              {badge.value}
            </Badge>
          ))}
        </div>
      )}

      {showHeadline && headline && (
        <div className="text-sm leading-relaxed text-[var(--foreground)]">
          <MarkdownContent
            content={headline}
            citations={referencedCitations.length > 0 ? citations : undefined}
            hoveredCitationIndex={hoveredCitationIndex}
            onHoverCitation={setHoveredCitationIndex}
            onSelectCitation={onSelectCitation}
            onOpenTopology={onOpenTopology}
          />
        </div>
      )}

      {/* Reading Surface: Unified Single-Elevation Business Receipt Container */}
      {hasReceiptContent && (
        <div
          data-testid="business-receipt-panel"
          className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] divide-y divide-[var(--border)]/65"
        >
          {/* Band 1: Hero Metrics + right-aligned outcome badges */}
          {heroMetrics.length > 0 && (
            <div
              data-testid="kpi-metric-strip"
              className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 bg-[var(--muted)]/30 px-4 py-3.5 dark:bg-[var(--muted)]/20"
            >
              <div className="flex flex-wrap items-baseline gap-x-10 gap-y-3">
                {heroMetrics.map((metric) => (
                  <div key={metric.key} className="min-w-0">
                    <div
                      className={cn(
                        'text-2xl font-semibold tracking-tight tabular-nums leading-tight sm:text-[26px]',
                        metric.tone === 'success' && 'text-[var(--success)]',
                        metric.tone === 'warning' && 'text-[var(--warning)]',
                        metric.tone === 'danger' && 'text-[var(--destructive)]',
                        (!metric.tone || metric.tone === 'default') && 'text-[var(--foreground)]',
                      )}
                    >
                      {metric.value}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                      {metric.label}
                    </div>
                  </div>
                ))}
              </div>

              {badges.length > 0 && (
                <div className="flex shrink-0 flex-wrap items-center gap-1.5 pt-0.5">
                  {badges.map((badge) => (
                    <Badge
                      key={badge.key}
                      variant={BADGE_VARIANTS[badge.tone]}
                      data-testid={`business-badge-${badge.key}`}
                      data-tone={badge.tone}
                      title={badge.label}
                    >
                      {badge.value}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Band 2: Summary Fields (balanced horizontal bar for <=3 fields, clean 2-col list for >3) */}
          {visibleFields.length > 0 && (
            <div>
              {useBalancedSummaryBar ? (
                <dl
                  className={cn(
                    'grid grid-cols-1 divide-y divide-[var(--border)]/50 text-xs sm:divide-x sm:divide-y-0',
                    visibleFields.length === 2 && 'sm:grid-cols-2',
                    visibleFields.length === 3 && 'sm:grid-cols-3',
                  )}
                >
                  {visibleFields.map((f) => (
                    <div
                      key={f.key}
                      className="flex items-baseline justify-between gap-3 px-4 py-2.5 sm:flex-col sm:gap-0.5"
                    >
                      <dt className="shrink-0 text-[11px] text-[var(--muted-foreground)]">
                        {f.label}
                      </dt>
                      <dd className="min-w-0 break-words font-medium tabular-nums text-[var(--foreground)] [overflow-wrap:anywhere] sm:text-sm">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="space-y-1.5 px-4 py-2.5">
                  <dl className="grid grid-cols-1 gap-x-8 gap-y-1 text-xs sm:grid-cols-2">
                    {visibleFields.map((f) => (
                      <div
                        key={f.key}
                        className="flex items-baseline justify-between gap-3 border-b border-[var(--border)]/35 py-1.5 last:border-b-0"
                      >
                        <dt className="shrink-0 text-[var(--muted-foreground)]">{f.label}</dt>
                        <dd className="min-w-0 break-words text-right font-medium tabular-nums text-[var(--foreground)] [overflow-wrap:anywhere]">
                          {f.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {hasFieldOverflow && (
                    <button
                      type="button"
                      onClick={() => setShowAllFields((v) => !v)}
                      className="text-[11px] font-medium text-[var(--primary)] hover:underline"
                    >
                      {showAllFields ? '收起其余字段' : `展开全部（共 ${displayFields.length} 项）`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Band 3: Embedded Interactive Business Entity Strips */}
          {entities.length > 0 && (
            <div className="divide-y divide-[var(--border)]/50">
              {entities.map((entity) => (
                <BusinessEntityStrip
                  key={`${entity.entityType}-${entity.entityId}`}
                  entity={entity}
                  detailFields={entityDetailFields}
                  runId={runId}
                  embedded
                  onOpenTopology={onOpenTopology}
                />
              ))}
            </div>
          )}

          {/* Band 4: Integrated Primary Deliverable Footer */}
          {primaryArtifact && (
            <div className="bg-[var(--muted)]/15">
              <AttachmentItem
                name={primaryArtifact.name}
                mimeType={primaryArtifact.mimeType}
                sizeBytes={primaryArtifact.sizeBytes}
                version={primaryArtifact.version}
                data-testid={`result-artifact-${primaryArtifact.artifactId}`}
                className="w-full justify-between rounded-none border-0 bg-transparent px-4 py-2.5 hover:bg-[var(--accent)]/35"
                onPreview={() => onSelectArtifact?.(primaryArtifact)}
                onDownload={onDownloadArtifact ? () => onDownloadArtifact(primaryArtifact) : undefined}
              />

              {secondaryArtifacts.length > 0 && (
                <div className="border-t border-[var(--border)]/45 px-4 py-2">
                  <button
                    type="button"
                    onClick={() => setShowIntermediate((v) => !v)}
                    className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
                  >
                    {showIntermediate ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    查看全部产物（另 {secondaryArtifacts.length} 个过程产物）
                  </button>
                  {showIntermediate && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {secondaryArtifacts.map((art) => (
                        <AttachmentItem
                          key={art.artifactId}
                          name={art.name}
                          mimeType={art.mimeType}
                          sizeBytes={art.sizeBytes}
                          version={art.version}
                          compact
                          data-testid={`result-artifact-${art.artifactId}`}
                          onPreview={() => onSelectArtifact?.(art)}
                          onDownload={onDownloadArtifact ? () => onDownloadArtifact(art) : undefined}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Surface: lightweight inline fields + artifacts */}
      {compact && visibleFields.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
          {visibleFields.map((f) => (
            <div
              key={f.key}
              className="flex items-baseline justify-between gap-3 border-b border-[var(--border)]/40 py-1"
            >
              <dt className="shrink-0 text-[var(--muted-foreground)]">{f.label}</dt>
              <dd className="min-w-0 break-words text-right font-medium tabular-nums text-[var(--foreground)] [overflow-wrap:anywhere]">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {compact && primaryArtifact && (
        <div className="flex flex-wrap gap-1.5">
          <AttachmentItem
            name={primaryArtifact.name}
            mimeType={primaryArtifact.mimeType}
            sizeBytes={primaryArtifact.sizeBytes}
            version={primaryArtifact.version}
            compact
            data-testid={`result-artifact-${primaryArtifact.artifactId}`}
            onPreview={() => onSelectArtifact?.(primaryArtifact)}
            onDownload={onDownloadArtifact ? () => onDownloadArtifact(primaryArtifact) : undefined}
          />
        </div>
      )}

      {/* Tier 3: Multi-row Detail Tables + Optional Collapsed Chart */}
      {tables.length > 0 && (
        <div className="space-y-2">
          {chartSeries && (
            <div className="space-y-1.5">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowChart((v) => !v)}
                  data-testid="toggle-result-chart-btn"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  <BarChart3 className="h-3 w-3" />
                  {showChart ? '隐藏对比图表' : '展示对比图表'}
                </button>
              </div>
              {showChart && (
                <MiniBarChart title={chartSeries.title} points={chartSeries.points} />
              )}
            </div>
          )}

          {tables.map((tbl) => (
            <div
              key={tbl.key}
              className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]"
            >
              <div className="border-b border-[var(--border)]/70 bg-[var(--muted)]/25 px-3.5 py-2 text-[11px] font-medium text-[var(--muted-foreground)]">
                {tbl.label}（{tbl.rows.length} 行）
              </div>
              <div className="overflow-x-auto">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="bg-[var(--muted)]/30">
                      {tbl.columns.map((col) => (
                        <TableHead
                          key={col.key}
                          className="h-8 whitespace-nowrap px-3 py-1.5 text-xs"
                        >
                          {col.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tbl.rows.map((row, idx) => (
                      <TableRow key={idx}>
                        {tbl.columns.map((col) => {
                          const cellVal = row[col.key] ?? '';
                          const isLongText = cellVal.length > 16;
                          return (
                            <TableCell
                              key={col.key}
                              className={cn(
                                'px-3 py-1.5 text-xs tabular-nums',
                                isLongText ? 'min-w-[160px]' : 'whitespace-nowrap',
                              )}
                            >
                              {cellVal}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tier 6: Default-collapsed Sources disclosure (only when 正文 actually cites them) */}
      {referencedCitations.length > 0 && (
        <ResourceReferenceStrip
          citations={referencedCitations}
          title="来源与依据"
          collapsible
          defaultOpen={false}
          hoveredCitationIndex={hoveredCitationIndex}
          onHoverCitation={setHoveredCitationIndex}
          onSelect={onSelectCitation}
          onOpenTopology={onOpenTopology}
        />
      )}
    </div>
  );
}

