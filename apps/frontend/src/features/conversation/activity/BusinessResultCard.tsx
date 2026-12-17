import { useState } from 'react';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import type { ArtifactRefDto } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';

export interface BusinessResultCardProps {
  output?: Record<string, unknown> | null;
  dsl?: WorkflowDSL | null;
  artifacts?: ArtifactRefDto[];
  onSelectArtifact?: (artifact: ArtifactRefDto) => void;
}

const KNOWN_LABELS: Record<string, string> = {
  batchId: '批次编号',
  dataRevision: '数据版本',
  totalShippedQty: '实发数量',
  totalBilledQty: '开票数量',
  discrepancyRate: '差异率',
  passed: '核验结论',
  approvalId: '审批单号',
  status: '业务状态',
  idempotentReused: '幂等复用',
  summary: '结论摘要',
};

function formatScalar(
  value: unknown,
  format?: 'plain' | 'percent' | 'currency' | 'number' | 'boolean',
  key?: string,
): string {
  if (typeof value === 'boolean') {
    return value ? '是 / 通过' : '否';
  }
  if (typeof value === 'number') {
    if (format === 'percent' || key?.toLowerCase().includes('rate')) {
      return `${(value * 100).toFixed(2).replace(/\.00$/, '')}%`;
    }
    if (format === 'currency') {
      return `¥${value.toLocaleString()}`;
    }
    return String(value);
  }
  return String(value ?? '');
}

function extractHeadline(output: Record<string, unknown>): string | null {
  for (const k of ['summary', 'message', 'conclusion', 'feedback', 'text']) {
    const v = output[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  for (const val of Object.values(output)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nested = extractHeadline(val as Record<string, unknown>);
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * 领域模块 3：Business Presentation Model
 * 根据 Workflow Output Schema（含 presentation 提示）渲染真实业务结果与交付产物，
 * 避免硬编码单一流程字段猜测。
 */
export function BusinessResultCard({
  output,
  dsl,
  artifacts = [],
  onSelectArtifact,
}: BusinessResultCardProps) {
  const [showIntermediate, setShowIntermediate] = useState(false);

  const hasOutput = Boolean(output && Object.keys(output).length > 0);
  if (!hasOutput && artifacts.length === 0) return null;

  const headline = output ? extractHeadline(output) : null;

  const sections: Array<{
    key: string;
    label: string;
    fields: Array<{ key: string; label: string; value: string }>;
  }> = [];

  if (output) {
    const outputDefs = dsl?.outputs ?? [];
    if (outputDefs.length > 0) {
      for (const def of outputDefs) {
        const val = output[def.key];
        if (val === undefined || val === null) continue;
        const sectionLabel = def.presentation?.label ?? KNOWN_LABELS[def.key] ?? def.key;
        if (typeof val === 'object' && !Array.isArray(val)) {
          const fields: Array<{ key: string; label: string; value: string }> = [];
          for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
            if (
              v === null ||
              v === undefined ||
              typeof v === 'object' ||
              k === 'summary' ||
              k === 'message' ||
              k === 'feedback'
            ) {
              continue;
            }
            fields.push({
              key: `${def.key}.${k}`,
              label: KNOWN_LABELS[k] ?? k,
              value: formatScalar(v, def.presentation?.format, k),
            });
          }
          if (fields.length > 0) {
            sections.push({ key: def.key, label: sectionLabel, fields: fields.slice(0, 6) });
          }
        } else if (typeof val !== 'object') {
          sections.push({
            key: def.key,
            label: sectionLabel,
            fields: [
              {
                key: def.key,
                label: sectionLabel,
                value: formatScalar(val, def.presentation?.format, def.key),
              },
            ],
          });
        }
      }
    }

    if (sections.length === 0) {
      const topFields: Array<{ key: string; label: string; value: string }> = [];
      for (const [k, v] of Object.entries(output)) {
        if (
          v === null ||
          v === undefined ||
          typeof v === 'object' ||
          k === 'summary' ||
          k === 'message' ||
          k === 'feedback'
        ) {
          continue;
        }
        topFields.push({
          key: k,
          label: KNOWN_LABELS[k] ?? k,
          value: formatScalar(v, undefined, k),
        });
      }
      if (topFields.length > 0) {
        sections.push({ key: 'summary', label: '业务结果', fields: topFields.slice(0, 6) });
      }
    }
  }

  const finalArtifact =
    artifacts.find((a) => a.name.includes('approval') || a.name.includes('report')) ??
    artifacts[artifacts.length - 1];
  const intermediateArtifacts = finalArtifact
    ? artifacts.filter((a) => a.artifactId !== finalArtifact.artifactId)
    : [];

  return (
    <div data-testid="business-result-card" className="space-y-3">
      {headline && (
        <p className="text-sm leading-relaxed text-[var(--foreground)]">{headline}</p>
      )}

      {sections.length > 0 && (
        <div className="space-y-2">
          {sections.map((sec) => (
            <div
              key={sec.key}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)]/70 p-3"
            >
              <div className="mb-2 text-[11px] font-medium text-[var(--muted-foreground)]">
                {sec.label}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {sec.fields.map((f) => (
                  <div key={f.key} className="min-w-0">
                    <div className="text-[11px] text-[var(--muted-foreground)]">{f.label}</div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-[var(--foreground)]">
                      {f.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {finalArtifact && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectArtifact?.(finalArtifact)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--primary)]/60"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>{finalArtifact.name}</span>
          </button>

          {intermediateArtifacts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowIntermediate((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              {showIntermediate ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              查看 {intermediateArtifacts.length} 个过程产物
            </button>
          )}
        </div>
      )}

      {showIntermediate && intermediateArtifacts.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {intermediateArtifacts.map((art) => (
            <button
              key={art.artifactId}
              type="button"
              onClick={() => onSelectArtifact?.(art)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <FileText className="h-3 w-3" />
              {art.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
