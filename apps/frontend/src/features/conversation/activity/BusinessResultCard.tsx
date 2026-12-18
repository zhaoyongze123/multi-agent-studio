import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ArtifactRefDto } from '@studio/contracts';
import type { VariableDef, WorkflowDSL } from '@studio/workflow-dsl';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  buildBusinessPresentation,
  shouldRenderHeadline,
  type BusinessBadge,
} from '../business-presentation';

export interface BusinessResultCardProps {
  output?: Record<string, unknown> | null;
  dsl?: WorkflowDSL | null;
  artifacts?: ArtifactRefDto[];
  outputSchema?: VariableDef[];
  /** 已展示的自然语言正文，用于与结构化摘要去重 */
  narrative?: string | null;
  compact?: boolean;
  testId?: string;
  onSelectArtifact?: (artifact: ArtifactRefDto) => void;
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

const DEFAULT_VISIBLE_FIELDS = 12;

/**
 * 领域模块 3：Business Presentation Model
 * 消费统一的 buildBusinessPresentation 模型渲染标量、嵌套分组、结构化表格与交付产物。
 */
export function BusinessResultCard({
  output,
  dsl,
  artifacts = [],
  outputSchema,
  narrative,
  compact = false,
  testId = 'business-result-card',
  onSelectArtifact,
}: BusinessResultCardProps) {
  const [showIntermediate, setShowIntermediate] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  const hasOutput = Boolean(output && Object.keys(output).length > 0);
  if (!hasOutput && artifacts.length === 0) return null;

  const { headline, sections, tables, badges, primaryArtifact, secondaryArtifacts } =
    buildBusinessPresentation(output, dsl, artifacts, outputSchema);
  const showHeadline = shouldRenderHeadline(narrative, headline);
  const hasVisibleContent =
    badges.length > 0 ||
    sections.length > 0 ||
    tables.length > 0 ||
    Boolean(primaryArtifact || secondaryArtifacts.length) ||
    Boolean(showHeadline && headline);
  if (!hasVisibleContent) return null;

  return (
    <div data-testid={testId} className={compact ? 'space-y-2' : 'space-y-3'}>
      {badges.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {badges.map((badge) => (
            <Badge
              key={badge.key}
              variant={BADGE_VARIANTS[badge.tone]}
              data-testid={`business-badge-${badge.key}`}
              data-tone={badge.tone}
              title={badge.label}
            >
              {badge.label}: {badge.value}
            </Badge>
          ))}
        </div>
      )}

      {showHeadline && headline && (
        <div className="text-sm leading-relaxed text-[var(--foreground)]">
          <MarkdownContent content={headline} />
        </div>
      )}

      {sections.length > 0 && (
        <div className="space-y-2">
          {sections.map((sec) => {
            const isExpanded = Boolean(expandedSections[sec.key]);
            const hasOverflow = sec.fields.length > DEFAULT_VISIBLE_FIELDS;
            const visibleFields =
              hasOverflow && !isExpanded ? sec.fields.slice(0, DEFAULT_VISIBLE_FIELDS) : sec.fields;

            return (
              <div
                key={sec.key}
                className={
                  compact
                    ? 'rounded-lg border border-[var(--border)] bg-[var(--card)]/70 p-2.5'
                    : 'rounded-lg border border-[var(--border)] bg-[var(--card)]/70 p-3'
                }
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
                    {sec.label}
                  </span>
                  {hasOverflow && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSections((prev) => ({ ...prev, [sec.key]: !isExpanded }))
                      }
                      className="text-[11px] text-[var(--primary)] hover:underline"
                    >
                      {isExpanded ? '收起字段' : `展开全部（${sec.fields.length} 项）`}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {visibleFields.map((f) => (
                    <div key={f.key} className="min-w-0">
                      <div className="text-[11px] text-[var(--muted-foreground)]">{f.label}</div>
                      <div className="mt-0.5 break-words text-xs font-semibold text-[var(--foreground)]">
                        {f.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tables.length > 0 && (
        <div className="space-y-2">
          {tables.map((tbl) => (
            <div
              key={tbl.key}
              className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]/70"
            >
              <div className="border-b border-[var(--border)] px-3 py-2 text-[11px] font-medium text-[var(--muted-foreground)]">
                {tbl.label}（{tbl.rows.length} 行）
              </div>
              <div className="overflow-x-auto">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="bg-[var(--muted)]/40">
                      {tbl.columns.map((col) => (
                        <TableHead key={col.key} className="h-8 px-3 py-1.5 text-xs">
                          {col.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tbl.rows.map((row, idx) => (
                      <TableRow key={idx}>
                        {tbl.columns.map((col) => (
                          <TableCell key={col.key} className="px-3 py-1.5 text-xs">
                            {row[col.key] ?? ''}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ))}
        </div>
      )}

      {primaryArtifact && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">交付产物</div>
          <div className="flex flex-wrap gap-2">
            <AttachmentItem
              name={primaryArtifact.name}
              mimeType={primaryArtifact.mimeType}
              sizeBytes={primaryArtifact.sizeBytes}
              version={primaryArtifact.version}
              data-testid={`result-artifact-${primaryArtifact.artifactId}`}
              onPreview={() => onSelectArtifact?.(primaryArtifact)}
            />
          </div>

          {secondaryArtifacts.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowIntermediate((v) => !v)}
                className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                {showIntermediate ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                查看全部产物（另 {secondaryArtifacts.length} 个过程产物）
              </button>
              {showIntermediate && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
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
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
