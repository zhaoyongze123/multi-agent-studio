import { BarChart3 } from 'lucide-react';
import { SlidingNumber } from '@/components/ui/upstream/motion-primitives/sliding-number';
import { cn } from '@/lib/utils';
import type { ChartDataPoint, KpiMetricItem, SourceCitationItem } from './chat-utils';
import { ResourceReferenceStrip } from './ResourceReferenceChip';

export function KpiMetricStrip({
  metrics,
  className,
}: {
  metrics: KpiMetricItem[];
  className?: string;
}) {
  if (metrics.length === 0) return null;

  return (
    <div
      data-testid="kpi-metric-strip"
      className={cn(
        'grid gap-2',
        metrics.length === 1
          ? 'grid-cols-1'
          : metrics.length === 2
            ? 'grid-cols-2'
            : 'grid-cols-2 sm:grid-cols-4',
        className,
      )}
    >
      {metrics.map((metric) => (
        <div
          key={metric.key}
          className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2.5"
        >
          <div className="truncate text-[11px] text-[var(--muted-foreground)]">
            {metric.label}
          </div>
          <div
            className={cn(
              'mt-1 truncate text-lg font-bold tracking-tight font-mono tabular-nums',
              metric.tone === 'warning' && 'text-[var(--warning)]',
              metric.tone === 'danger' && 'text-[var(--destructive)]',
              metric.tone === 'success' && 'text-[var(--success)]',
              (!metric.tone || metric.tone === 'default') && 'text-[var(--foreground)]',
            )}
          >
            {typeof metric.value === 'number' && Number.isFinite(metric.value) ? (
              <SlidingNumber value={metric.value} />
            ) : (
              metric.value
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MiniBarChart({
  title,
  points,
  className,
}: {
  title: string;
  points: ChartDataPoint[];
  className?: string;
}) {
  if (points.length < 2) return null;
  const maxVal = Math.max(...points.map((p) => p.value), 1);
  const rowHeight = 28;
  const labelWidth = 104;
  const valueWidth = 68;
  const barAreaWidth = 220;
  const totalWidth = labelWidth + barAreaWidth + valueWidth;
  const totalHeight = points.length * rowHeight + 8;

  return (
    <div
      data-testid="mini-bar-chart"
      className={cn(
        'rounded-lg border border-[var(--border)] bg-[var(--card)] p-3',
        className,
      )}
    >
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
        <BarChart3 className="h-3.5 w-3.5 text-[var(--primary)]" />
        <span>{title}</span>
      </div>
      <div className="overflow-x-auto">
        <svg
          role="img"
          aria-label={`${title} 柱状对比图`}
          viewBox={`0 0 ${totalWidth} ${totalHeight}`}
          className="h-auto w-full max-w-md"
        >
          {points.map((pt, idx) => {
            const y = idx * rowHeight + 4;
            const ratio = Math.max(0.04, pt.value / maxVal);
            const barWidth = Math.round(ratio * barAreaWidth);
            const clippedLabel = pt.label.length > 9 ? `${pt.label.slice(0, 9)}…` : pt.label;
            return (
              <g key={`${pt.label}-${idx}`} transform={`translate(0, ${y})`}>
                <text
                  x={0}
                  y={15}
                  fontSize="11"
                  fill="var(--muted-foreground)"
                >
                  {clippedLabel}
                </text>
                <rect
                  x={labelWidth}
                  y={4}
                  width={barAreaWidth}
                  height={14}
                  rx={4}
                  fill="var(--muted)"
                />
                <rect
                  x={labelWidth}
                  y={4}
                  width={barWidth}
                  height={14}
                  rx={4}
                  fill="var(--primary)"
                />
                <text
                  x={labelWidth + barAreaWidth + 8}
                  y={15}
                  fontSize="11"
                  fontWeight="600"
                  fill="var(--foreground)"
                >
                  {pt.formattedValue}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function SourceCitations({
  citations,
  onSelect,
  onOpenTopology,
  className,
}: {
  citations: SourceCitationItem[];
  onSelect?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  className?: string;
}) {
  return (
    <ResourceReferenceStrip
      citations={citations}
      title="引用来源"
      onSelect={onSelect}
      onOpenTopology={onOpenTopology}
      className={className}
    />
  );
}
