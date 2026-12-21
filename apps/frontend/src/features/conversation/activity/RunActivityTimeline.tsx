import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Layers,
  Loader2,
  RotateCcw,
  Table2,
  UserCheck,
} from 'lucide-react';
import type {
  ArtifactRefDto,
  RunSnapshot,
  WorkflowRunStatus,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  formatDurationLabel,
  formatToolDisplayName,
} from '@/components/blocks/ai-elements/chat-utils';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import {
  ToolCallCard,
  ToolCallInlineStrip,
  type UnifiedToolCallItem,
} from '@/components/blocks/ai-elements/ToolCallCard';
import { BorderTrail } from '@/components/motion-primitives/border-trail';
import { TextShimmer } from '@/components/motion-primitives/text-shimmer';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { HumanTaskForm } from '@/components/composite/HumanTaskForm';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AgentItem } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useCanvasWorkspace } from '@/stores/runtime-store';
import {
  buildBusinessPresentation,
  buildExecutionPresentation,
  isStructuredText,
} from '../business-presentation';
import {
  isMeaningfulHandoff,
  selectTimelineRounds,
  selectTimelineSummary,
  type AgentRunActivity,
  type GroupRunActivity,
  type RunActivity,
  type ToolRunActivity,
} from '../run-activity-projection';

export interface RunActivityTimelineProps {
  runId: string;
  workflowName?: string | null;
  activities: RunActivity[];
  isRunning: boolean;
  status?: WorkflowRunStatus;
  dsl?: WorkflowDSL | null;
  actorSnapshots?: RunSnapshot['actorSnapshots'];
  agentCatalog?: Map<string, AgentItem>;
  onSelectAgentActivity: (activity: AgentRunActivity) => void;
  onInspectNode: (nodeId: string, label?: string, attempt?: number, invocationId?: string) => void;
  onSelectHandoff: (edgeId: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto) => void;
  onDownloadArtifact?: (artifact: ArtifactRefDto) => void;
  onOpenTopology?: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

function findActiveStepLabel(activities: RunActivity[]): string | null {
  for (let i = activities.length - 1; i >= 0; i -= 1) {
    const act = activities[i];
    if (!act) continue;
    if (act.kind === 'group') {
      const nested = findActiveStepLabel(act.members);
      if (nested) return nested;
    } else if (act.kind === 'agent' && (act.status === 'running' || act.status === 'retrying')) {
      const runningTool = [...(act.parts ?? [])]
        .reverse()
        .find(
          (p): p is Extract<NonNullable<AgentRunActivity['parts']>[number], { kind: 'activity' }> =>
            p.kind === 'activity' &&
            p.activity.kind === 'tool' &&
            p.activity.status === 'running',
        );
      if (runningTool && runningTool.activity.kind === 'tool') {
        return `${act.actor.name} · ${formatToolDisplayName(runningTool.activity.toolName)}`;
      }
      return act.actor.name;
    }
  }
  return null;
}

function CollaborationGroup({
  activity,
  focused,
  children,
}: {
  activity: GroupRunActivity;
  focused: boolean;
  children: ReactNode;
}) {
  const [manual, setManual] = useState<boolean | null>(null);
  useEffect(() => {
    if (focused) setManual(true);
  }, [focused]);
  const completed = activity.members.filter((m) => m.status === 'succeeded').length;
  const expanded = manual ?? (focused || activity.status !== 'succeeded');
  return (
    <div data-testid="collaboration-group" data-group-id={activity.id} className="space-y-1.5">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setManual(!expanded)}
        className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <ChevronRight
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-transform duration-200',
            expanded && 'rotate-90',
          )}
        />
        <span className="font-medium text-[var(--foreground)]">
          {activity.actor.name} · {completed}/{activity.members.length} 已完成
        </span>
        <StatusBadge status={activity.status} />
      </button>
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-[var(--ease-out-expo)]',
          expanded ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
        )}
        aria-hidden={!expanded || undefined}
      >
        <div className="overflow-hidden">
          <div className="space-y-2.5 border-l border-[var(--border)] pl-3 pt-1">{children}</div>
        </div>
      </div>
      {activity.error && (
        <p className="break-words text-xs text-[var(--destructive)]">{activity.error}</p>
      )}
    </div>
  );
}

function formatTimelineHeading(
  workflowName: string | null | undefined,
  status: WorkflowRunStatus | undefined,
  isRunning: boolean,
  activeStepLabel: string | null,
): { title: string; subtitle: string | null } {
  const baseTitle = workflowName?.trim() || '协作过程';
  if (status === 'waiting_human') return { title: baseTitle, subtitle: '等待人工确认' };
  if (status === 'cancelling') return { title: baseTitle, subtitle: '正在取消' };
  if (status === 'cancel_failed') return { title: baseTitle, subtitle: '取消失败' };
  if (status === 'cancelled') return { title: baseTitle, subtitle: '已取消' };
  if (status === 'failed') return { title: baseTitle, subtitle: '执行异常' };
  if (isRunning || status === 'running' || status === 'pending') {
    return {
      title: baseTitle,
      subtitle: activeStepLabel ? `正在执行：${activeStepLabel}` : '协同执行中',
    };
  }
  return { title: baseTitle, subtitle: null };
}

function extractTier2Narrative(
  act: AgentRunActivity,
  execution: ReturnType<typeof buildExecutionPresentation>,
): string | null {
  const visibleSegments: string[] = [];
  for (const part of act.parts ?? []) {
    if (part.kind === 'text' && part.text.trim() && !isStructuredText(part.text)) {
      visibleSegments.push(part.text.trim());
    }
  }
  if (visibleSegments.length > 0) {
    return visibleSegments.join('\n\n');
  }
  if (execution.narrative?.trim()) {
    return execution.narrative.trim();
  }
  const fallbackSummary = act.summary?.trim();
  if (fallbackSummary && !isStructuredText(fallbackSummary)) {
    return fallbackSummary;
  }
  return null;
}

function extractAgentToolItems(act: AgentRunActivity): UnifiedToolCallItem[] {
  const items: UnifiedToolCallItem[] = [];
  for (const part of act.parts ?? []) {
    if (part.kind === 'activity' && part.activity.kind === 'tool') {
      const child: ToolRunActivity = part.activity;
      const mappedStatus: 'running' | 'completed' | 'failed' =
        child.status === 'running'
          ? 'running'
          : child.status === 'failed'
            ? 'failed'
            : 'completed';
      items.push({
        callId: child.callId || child.id,
        toolName: child.toolName,
        status: mappedStatus,
        summary: child.summary,
        durationMs: child.durationMs,
        connectorId: child.connectorId,
        args: child.args,
        result: child.result,
        error: child.error,
      });
    }
  }
  return items;
}

function extractAgentArtifacts(act: AgentRunActivity): ArtifactRefDto[] {
  const list: ArtifactRefDto[] = [];
  for (const part of act.parts ?? []) {
    if (part.kind === 'activity' && part.activity.kind === 'artifact') {
      list.push(part.activity.artifact);
    }
  }
  return list;
}

interface SubAgentStepRowProps {
  act: AgentRunActivity;
  focused: boolean;
  dsl?: WorkflowDSL | null;
  actorSnapshots?: RunSnapshot['actorSnapshots'];
  agentCatalog?: Map<string, AgentItem>;
  itemRef: (el: HTMLDivElement | null) => void;
  onUserInteract: () => void;
  onSelectAgentActivity: (activity: AgentRunActivity) => void;
  onInspectNode: (nodeId: string, label?: string, attempt?: number, invocationId?: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto) => void;
  onDownloadArtifact?: (artifact: ArtifactRefDto) => void;
}

function SubAgentStepRow({
  act,
  focused,
  dsl,
  actorSnapshots,
  agentCatalog,
  itemRef,
  onUserInteract,
  onSelectAgentActivity,
  onInspectNode,
  onSelectArtifact,
  onDownloadArtifact,
}: SubAgentStepRowProps) {
  const bodyText = act.content?.trim() ?? '';
  const dslNode = act.nodeId ? dsl?.nodes.find((n) => n.id === act.nodeId) : undefined;
  const outputSchema =
    dslNode && (dslNode.type === 'agent' || dslNode.type === 'supervisor')
      ? dslNode.config.outputSchema
      : undefined;

  const workbenchAgentId =
    dslNode?.type === 'agent'
      ? dslNode.config.agentRef.workbenchAgentId
      : dslNode?.type === 'supervisor'
        ? dslNode.config.supervisorAgentRef.workbenchAgentId
        : undefined;

  // Historical immutability: prefer snapshot.actorSnapshots captured at run start, then fall back to live catalog.
  const historicalIdentity =
    (workbenchAgentId ? actorSnapshots?.[workbenchAgentId] : undefined) ??
    actorSnapshots?.[act.actor.id] ??
    (act.nodeId ? actorSnapshots?.[act.nodeId] : undefined);
  const liveAgent =
    (workbenchAgentId ? agentCatalog?.get(workbenchAgentId) : undefined) ??
    agentCatalog?.get(act.actor.id);
  const resolvedAvatar = historicalIdentity?.avatar ?? liveAgent?.avatar ?? null;

  // 紧凑展示面：仅按 Schema 与非空明细决定是否呈现增量业务数据，彻底移除固定「结构化结果」开关
  const compactExecution = useMemo(
    () =>
      buildExecutionPresentation({
        output: act.output,
        streamingText: bodyText,
        dsl,
        outputSchema,
        surface: 'compact',
      }),
    [act.output, bodyText, dsl, outputSchema],
  );

  // 仅用于头部三层业务状态徽标（如「需整改」「核验通过」「已提交」）
  const headerPresentation = useMemo(
    () =>
      buildBusinessPresentation(
        compactExecution.output,
        dsl,
        [],
        outputSchema,
        'reading',
      ),
    [compactExecution.output, dsl, outputSchema],
  );

  const narrative = useMemo(
    () => extractTier2Narrative(act, compactExecution),
    [act, compactExecution],
  );
  const toolItems = useMemo(() => extractAgentToolItems(act), [act]);
  const stepArtifacts = useMemo(() => extractAgentArtifacts(act), [act]);

  const compactTables = compactExecution.presentation.tables;
  const compactFields = compactExecution.presentation.standardFields;
  const compactEntities = compactExecution.presentation.entities;
  const [openTableKey, setOpenTableKey] = useState<string | null>(null);
  const [narrativeExpanded, setNarrativeExpanded] = useState(false);

  const agentTitle = `${act.actor.name}${
    act.ordinal !== undefined
      ? ` · 任务 ${act.ordinal + 1}`
      : act.supervisorTurn !== undefined
        ? ` · 第 ${act.supervisorTurn} 次决策`
        : ''
  }`;
  const durationLabel = formatDurationLabel(act.durationMs);
  const primaryOutcomeBadge = headerPresentation.badges[0];
  const primaryEntity = headerPresentation.entities[0];
  const stepKey = `${act.nodeId ?? act.id}-${act.attempt ?? 1}`;

  const isStepRunning = act.status === 'running' || act.status === 'retrying';
  const isStepFailed = act.status === 'failed';
  const isLongNarrative =
    !isStepRunning &&
    Boolean(narrative) &&
    (narrative!.length > 180 || narrative!.split('\n').length > 3);
  const clampNarrative = isLongNarrative && !narrativeExpanded;

  return (
    <div
      ref={itemRef}
      data-activity-id={act.id}
      data-activity-focused={focused ? 'true' : 'false'}
      data-testid={`subagent-step-${stepKey}`}
      className={cn(
        'group/step relative min-w-0 space-y-1.5 rounded-lg px-2 py-2 text-sm transition-colors duration-150',
        focused && 'bg-[var(--primary)]/5',
        isStepRunning && 'bg-[var(--primary)]/[0.03] ring-1 ring-[var(--primary)]/15',
        !focused && !isStepRunning && 'hover:bg-[var(--muted)]/30',
      )}
    >
      {isStepRunning && <BorderTrail size={64} />}
      {/* Vertical timeline node marker anchored on the parent round rail */}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -left-[17px] top-[14px] h-2 w-2 rounded-full ring-2 ring-[var(--card)] transition-colors',
          isStepRunning
            ? 'bg-[var(--running)] motion-safe:animate-pulse'
            : isStepFailed
              ? 'bg-[var(--destructive)]'
              : 'bg-[var(--success)]',
        )}
      />

      {/* Tier 2 Header: Unified ResourceAvatar + Agent Identity + Business Outcome Badge + Subtle Duration */}
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          data-testid={`report-node-${act.nodeId ?? act.id}`}
          data-activity-focused={focused ? 'true' : 'false'}
          data-invocation-id={act.invocationId}
          data-status={act.status}
          onClick={() => {
            onUserInteract();
            onSelectAgentActivity(act);
          }}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          <ResourceAvatar
            avatar={resolvedAvatar}
            name={historicalIdentity?.name ?? act.actor.name}
            fallbackIcon="sparkles"
            size="sm"
            className="mt-0.5"
            data-testid={`subagent-avatar-${act.nodeId ?? act.id}`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="break-words text-sm font-medium leading-snug text-[var(--foreground)]">
                {agentTitle}
              </span>

              {/* 3-Tier Status: Business Outcome / Generic Entity Status takes precedence over technical succeeded */}
              {primaryOutcomeBadge ? (
                <Badge variant={primaryOutcomeBadge.tone} className="text-[11px]">
                  {primaryOutcomeBadge.value}
                </Badge>
              ) : primaryEntity?.status ? (
                <Badge variant={primaryEntity.tone} className="text-[11px]">
                  {primaryEntity.status}
                </Badge>
              ) : null}

              {isStepRunning ? (
                <StatusBadge status={act.status} category="execution" />
              ) : isStepFailed ? (
                <StatusBadge status="failed" category="execution" />
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-[var(--muted-foreground)]">
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--success)]" />
                  <span>{durationLabel || '已完成'}</span>
                </span>
              )}
            </div>
          </div>
        </button>

        {act.nodeId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={`inspect-node-${stepKey}`}
            data-invocation-id={act.invocationId}
            onClick={(e) => {
              e.stopPropagation();
              onUserInteract();
              onInspectNode(act.nodeId!, act.actor.name, act.attempt, act.invocationId);
            }}
            className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-[var(--muted-foreground)] opacity-75 transition-opacity hover:text-[var(--foreground)] group-hover/step:opacity-100 focus-visible:opacity-100"
          >
            <ExternalLink className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline">查看详情</span>
            <span className="sm:hidden">详情</span>
          </Button>
        )}
      </div>

      {/* Tier 2 Body: Concise Narrative + Inline Tool Chips + Business-Semantic Incremental Evidence */}
      <div className="min-w-0 space-y-1.5 pl-0 sm:pl-9">
        {narrative ? (
          <div className="min-w-0 space-y-1">
            <div
              className={cn(
                'relative min-w-0 text-xs leading-relaxed text-[var(--foreground)]/90',
                clampNarrative &&
                  'max-h-[4.75rem] overflow-hidden after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-6 after:bg-gradient-to-t after:from-[var(--card)] after:to-transparent',
              )}
            >
              <MarkdownContent content={narrative} isAnimating={act.status === 'running'} />
            </div>
            {isLongNarrative && (
              <button
                type="button"
                data-testid={`toggle-step-narrative-${stepKey}`}
                onClick={() => {
                  onUserInteract();
                  setNarrativeExpanded((v) => !v);
                }}
                className="text-[11px] font-medium text-[var(--primary)] transition-colors hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
              >
                {narrativeExpanded ? '收起' : '展开全文'}
              </button>
            )}
          </div>
        ) : isStepRunning && toolItems.length === 0 && !compactExecution.structuredInProgress ? (
          <div className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
            <span>正在分析上下文并规划步骤…</span>
          </div>
        ) : null}

        {compactExecution.structuredInProgress && act.status === 'running' && (
          <p className="text-xs text-[var(--muted-foreground)]">正在整理核验结论…</p>
        )}

        {/* Inline Tool Action Chips (running/failed preserve real order; completed aggregate >3) */}
        {toolItems.length > 0 && (
          <ToolCallInlineStrip
            tools={toolItems}
            stepKey={stepKey}
            mode="business"
            onInteract={onUserInteract}
          />
        )}

        {/* Schema-driven Compact Incremental Evidence: non-empty detail tables (business-semantic trigger, never generic "结构化结果") */}
        {compactTables.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {compactTables.map((tbl) => {
                const isTableOpen = openTableKey === tbl.key;
                return (
                  <button
                    key={tbl.key}
                    type="button"
                    data-testid={`agent-table-toggle-${stepKey}-${tbl.rawKey ?? tbl.key}`}
                    aria-expanded={isTableOpen}
                    onClick={() => {
                      onUserInteract();
                      setOpenTableKey((prev) => (prev === tbl.key ? null : tbl.key));
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                      isTableOpen
                        ? 'border-[var(--primary)]/40 bg-[var(--accent)] text-[var(--foreground)]'
                        : 'border-[var(--border)] bg-[var(--muted)]/40 text-[var(--muted-foreground)] hover:bg-[var(--accent)]/60 hover:text-[var(--foreground)]',
                    )}
                  >
                    <Table2 className="h-3 w-3 shrink-0" />
                    <span>
                      {tbl.label}（{tbl.rows.length} 条）
                    </span>
                    <ChevronRight
                      className={cn(
                        'h-3 w-3 shrink-0 transition-transform duration-200',
                        isTableOpen && 'rotate-90',
                      )}
                    />
                  </button>
                );
              })}
            </div>

            {compactTables
              .filter((tbl) => tbl.key === openTableKey)
              .map((tbl) => (
                <div
                  key={`${tbl.key}-panel`}
                  data-testid={`agent-table-panel-${stepKey}-${tbl.rawKey ?? tbl.key}`}
                  className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--background)]"
                >
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow>
                        {tbl.columns.map((col) => (
                          <TableHead
                            key={col.key}
                            className="h-7 whitespace-nowrap px-2.5 text-[11px] font-medium text-[var(--muted-foreground)]"
                          >
                            {col.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tbl.rows.map((row, idx) => (
                        <TableRow key={idx}>
                          {tbl.columns.map((col) => (
                            <TableCell
                              key={col.key}
                              className="max-w-[220px] break-words px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                            >
                              {row[col.key] || '—'}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ))}
          </div>
        )}

        {/* Explicit Compact-Surface Business Fields (only when declared in DSL presentation.surfaces) */}
        {compactFields.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
            {compactFields.map((field) => (
              <span key={field.key} className="inline-flex items-center gap-1">
                <span>{field.label}</span>
                <span className="font-medium tabular-nums text-[var(--foreground)]">
                  {field.value}
                </span>
              </span>
            ))}
          </div>
        )}

        {/* Explicit Compact-Surface Entities */}
        {compactEntities.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {compactEntities.map((entity) => (
              <span
                key={`${entity.entityType}-${entity.entityId}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--muted)]/30 px-2 py-0.5 text-[11px]"
              >
                <span className="font-mono font-medium text-[var(--foreground)]">
                  {entity.entityId}
                </span>
                <span className="text-[var(--muted-foreground)]">{entity.title}</span>
                {entity.status && (
                  <Badge variant={entity.tone} className="h-4 px-1.5 text-[10px]">
                    {entity.status}
                  </Badge>
                )}
              </span>
            ))}
          </div>
        )}

        {/* Direct Step Artifacts */}
        {stepArtifacts.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {stepArtifacts.map((art) => (
              <AttachmentItem
                key={art.artifactId}
                compact
                name={art.name}
                mimeType={art.mimeType}
                sizeBytes={art.sizeBytes}
                version={art.version}
                onPreview={() => onSelectArtifact(art)}
                onDownload={onDownloadArtifact ? () => onDownloadArtifact(art) : undefined}
              />
            ))}
          </div>
        )}

        {act.error && (
          <p className="break-words text-xs text-[var(--destructive)] [overflow-wrap:anywhere]">
            {act.error}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * 三级渐进式多智能体协作时间线：
 * - 第一级：折叠摘要栏（Agent 数量 · 执行轮次 · 返工次数）
 * - 第二级：按执行轮次分组展示，隐藏普通顺序连线，突出返工与条件分支
 * - 第三级：单 Agent 呈现精简正文、内联可点击工具芯片，仅在 Schema 声明或存在非空明细时按业务语义按需展开；完整原始数据直达执行详情 Inspector
 */
export function RunActivityTimeline({
  runId,
  workflowName,
  activities,
  isRunning,
  status,
  dsl,
  actorSnapshots,
  agentCatalog,
  onSelectAgentActivity,
  onInspectNode,
  onSelectHandoff,
  onSelectArtifact,
  onDownloadArtifact,
  onOpenTopology,
  onResolveHumanTask,
}: RunActivityTimelineProps) {
  const focus = useCanvasWorkspace((s) => s.focus);
  const summary = useMemo(
    () => selectTimelineSummary(activities, focus, runId),
    [activities, focus, runId],
  );
  const rounds = useMemo(() => selectTimelineRounds(activities), [activities]);
  const activeStepLabel = useMemo(
    () => (isRunning ? findActiveStepLabel(activities) : null),
    [activities, isRunning],
  );
  const resolvedWorkflowName = workflowName?.trim() || dsl?.meta.name?.trim() || null;
  const heading = useMemo(
    () => formatTimelineHeading(resolvedWorkflowName, status, isRunning, activeStepLabel),
    [resolvedWorkflowName, status, isRunning, activeStepLabel],
  );

  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const needsAttention =
    status === 'failed' || status === 'cancel_failed' || status === 'waiting_human';
  const expanded = summary.hasPendingHuman || (manualExpanded ?? (isRunning || needsAttention));
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastScrolledFocusKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setManualExpanded(null);
  }, [runId]);

  const handleUserInteract = () => {
    if (expanded && manualExpanded === null) {
      setManualExpanded(true);
    }
  };

  useEffect(() => {
    if (!focus || focus.runId !== runId || !summary.focusedActivityId) {
      lastScrolledFocusKeyRef.current = null;
      return;
    }
    const focusKey = `${focus.runId}:${summary.focusedActivityId}`;
    if (lastScrolledFocusKeyRef.current === focusKey) return;

    lastScrolledFocusKeyRef.current = focusKey;
    setManualExpanded(true);
    const targetId = summary.focusedActivityId;
    requestAnimationFrame(() => {
      itemRefs.current[targetId]?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'nearest',
      });
    });
  }, [focus, runId, summary.focusedActivityId]);

  if (activities.length === 0) return null;

  const renderActivity = (act: RunActivity): ReactNode => {
    const focused = summary.focusedActivityId === act.id;

    switch (act.kind) {
      case 'group':
        return (
          <CollaborationGroup
            key={act.id}
            activity={act}
            focused={act.members.some((m) => m.id === summary.focusedActivityId)}
          >
            {act.members.map(renderActivity)}
          </CollaborationGroup>
        );

      case 'agent':
        return (
          <SubAgentStepRow
            key={act.id}
            act={act}
            focused={focused}
            dsl={dsl}
            actorSnapshots={actorSnapshots}
            agentCatalog={agentCatalog}
            itemRef={(el) => {
              itemRefs.current[act.id] = el;
            }}
            onUserInteract={handleUserInteract}
            onSelectAgentActivity={onSelectAgentActivity}
            onInspectNode={onInspectNode}
            onSelectArtifact={onSelectArtifact}
            onDownloadArtifact={onDownloadArtifact}
          />
        );

      case 'tool': {
        const mappedStatus: 'running' | 'completed' | 'failed' =
          act.status === 'running'
            ? 'running'
            : act.status === 'failed'
              ? 'failed'
              : 'completed';
        return (
          <div
            key={act.id}
            ref={(el) => {
              itemRefs.current[act.id] = el;
            }}
            data-activity-id={act.id}
          >
            <ToolCallCard
              tool={{
                callId: act.callId || act.id,
                toolName: act.toolName,
                status: mappedStatus,
                summary: act.summary,
                durationMs: act.durationMs,
                connectorId: act.connectorId,
                args: act.args,
                result: act.result,
                error: act.error,
              }}
              mode="business"
            />
          </div>
        );
      }

      case 'handoff': {
        // 抑制普通顺序连线（时间线纵向排列已自然表达先后关系），仅保留条件分支命中或返工路由
        if (!isMeaningfulHandoff(act)) return null;
        return (
          <div
            key={act.id}
            ref={(el) => {
              itemRefs.current[act.id] = el;
            }}
            data-testid={`activity-handoff-${act.edgeId}`}
            data-activity-id={act.id}
            data-activity-focused={focused ? 'true' : 'false'}
            onClick={() => {
              handleUserInteract();
              onSelectHandoff(act.edgeId);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleUserInteract();
                onSelectHandoff(act.edgeId);
              }
            }}
            className={cn(
              'flex cursor-pointer flex-wrap items-center gap-1.5 rounded-md px-2 py-1 text-[11px] transition-colors',
              focused
                ? 'bg-[var(--primary)]/5 text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50 hover:text-[var(--foreground)]',
            )}
          >
            <GitBranch className="h-3 w-3 shrink-0 text-[var(--primary)]" />
            <span className="font-medium text-[var(--foreground)]/85">
              命中分支 · {act.edgeLabel}
            </span>
          </div>
        );
      }

      case 'human':
        return (
          <div
            key={act.id}
            ref={(el) => {
              itemRefs.current[act.id] = el;
            }}
            data-activity-id={act.id}
            className="space-y-2"
          >
            {act.humanTask && act.humanTask.status === 'pending' && onResolveHumanTask ? (
              <HumanTaskForm
                task={act.humanTask}
                onResolve={onResolveHumanTask}
                testIdPrefix={`chat-human-${act.humanTask.taskId}`}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--card)]/60 px-2.5 py-1.5 text-xs">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  <span className="break-words">{act.actor.name}</span>
                </span>
                <StatusBadge status={act.status} />
              </div>
            )}
          </div>
        );

      case 'artifact':
        return (
          <AttachmentItem
            key={act.id}
            compact
            name={act.artifact.name}
            mimeType={act.artifact.mimeType}
            sizeBytes={act.artifact.sizeBytes}
            version={act.artifact.version}
            onPreview={() => onSelectArtifact(act.artifact)}
            onDownload={onDownloadArtifact ? () => onDownloadArtifact(act.artifact) : undefined}
          />
        );
    }
  };

  const showRoundHeaders = rounds.length > 1;

  return (
    <div
      data-testid={`run-activity-timeline-${runId}`}
      className={cn(
        'overflow-hidden rounded-xl border bg-[var(--card)]/70 transition-colors duration-200',
        isRunning
          ? 'border-[var(--primary)]/25'
          : 'border-[var(--border)]',
      )}
    >
      <div className="flex items-center gap-1 pr-2">
        <button
          type="button"
          data-testid="subagent-trace-toggle"
          aria-expanded={expanded}
          onClick={() => setManualExpanded(!expanded)}
          disabled={summary.hasPendingHuman}
          className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition-colors hover:bg-[var(--accent)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <ChevronRight
              className={cn(
                'h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform duration-200',
                expanded && 'rotate-90',
              )}
            />
            {isRunning || status === 'cancelling' ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
            ) : (
              <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
            )}
            <span
              data-testid="timeline-workflow-title"
              className="truncate font-medium text-[var(--foreground)]"
            >
              {heading.title}
            </span>
            {heading.subtitle ? (
              <span className="truncate text-[11px] text-[var(--muted-foreground)]">
                ·{' '}
                {isRunning ? (
                  <TextShimmer as="span">{heading.subtitle}</TextShimmer>
                ) : (
                  heading.subtitle
                )}
              </span>
            ) : null}
            {status && !isRunning && <StatusBadge status={status} category="execution" />}
          </div>
          <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {summary.countLabel}
          </span>
        </button>

        {onOpenTopology && (
          <button
            type="button"
            data-testid="timeline-open-topology"
            onClick={() => onOpenTopology(runId)}
            title="在右侧工作区查看该工作流执行拓扑"
            aria-label={`查看 ${heading.title} 执行拓扑`}
            className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <GitBranch className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline">拓扑</span>
          </button>
        )}
      </div>

      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-[var(--ease-out-expo)]',
          expanded ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
        )}
        aria-hidden={!expanded || undefined}
      >
        <div className="overflow-hidden">
          <div className="border-t border-[var(--border)]/75 px-3 py-3">
            <div className="space-y-3.5">
              {rounds.map((roundGroup) => (
                <div
                  key={`round-${roundGroup.round}`}
                  data-testid={`timeline-round-${roundGroup.round}`}
                  className="space-y-2"
                >
                  {roundGroup.reworkTrigger && (
                    <div
                      ref={(el) => {
                        itemRefs.current[roundGroup.reworkTrigger!.id] = el;
                      }}
                      data-testid={`activity-handoff-${roundGroup.reworkTrigger.edgeId}`}
                      data-activity-id={roundGroup.reworkTrigger.id}
                      data-activity-focused={
                        summary.focusedActivityId === roundGroup.reworkTrigger.id ? 'true' : 'false'
                      }
                      onClick={() => {
                        handleUserInteract();
                        onSelectHandoff(roundGroup.reworkTrigger!.edgeId);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleUserInteract();
                          onSelectHandoff(roundGroup.reworkTrigger!.edgeId);
                        }
                      }}
                      className={cn(
                        'flex cursor-pointer flex-wrap items-center gap-1.5 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2.5 py-1.5 text-[11px] text-[var(--foreground)] transition-colors hover:bg-[var(--warning)]/15',
                        summary.focusedActivityId === roundGroup.reworkTrigger.id &&
                          'ring-1 ring-[var(--warning)]',
                      )}
                    >
                      <RotateCcw className="h-3 w-3 shrink-0 text-[var(--warning)]" />
                      <span className="font-medium text-[var(--warning)]">触发返工</span>
                      {roundGroup.reworkTrigger.edgeLabel && (
                        <span className="text-[var(--foreground)]/90">
                          · {roundGroup.reworkTrigger.edgeLabel}
                        </span>
                      )}
                    </div>
                  )}

                  {showRoundHeaders && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[11px] font-semibold tracking-wide text-[var(--muted-foreground)]">
                        {roundGroup.label}
                      </span>
                      <span className="h-px flex-1 bg-[var(--border)]/70" />
                    </div>
                  )}

                  <div className="relative space-y-1.5 pl-5 before:pointer-events-none before:absolute before:bottom-3 before:left-[6px] before:top-3 before:w-px before:bg-[var(--border)]">
                    {roundGroup.activities.map(renderActivity)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
