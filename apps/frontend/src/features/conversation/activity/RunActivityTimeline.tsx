import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ExternalLink,
  GitBranch,
  Layers,
  LoaderCircleIcon,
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
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { ToolCallCard, ToolCallInlineStrip } from '@/components/blocks/ai-elements/ToolCallCard';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { HumanTaskForm } from '@/components/composite/HumanTaskForm';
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
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/upstream/trace';
import type { AgentItem } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useCanvasWorkspace } from '@/stores/runtime-store';
import {
  adaptGroupHeader,
  adaptSubagentHeader,
  adaptWorkflowTraceHeader,
  extractAgentToolTraceItems,
  findActiveStepLabel,
  type UpstreamTraceStatus,
} from '../adapters/agent-trace-adapter';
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

function TraceStatusGlyph({
  status,
  fallback,
}: {
  status: UpstreamTraceStatus;
  fallback?: ReactNode;
}) {
  if (status === 'running') {
    return <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />;
  }
  if (status === 'error') {
    return <CircleAlertIcon />;
  }
  if (fallback) {
    return <>{fallback}</>;
  }
  return <CircleCheckIcon />;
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
  const vm = useMemo(() => adaptGroupHeader(activity), [activity]);
  const expanded = manual ?? (focused || activity.status !== 'succeeded');

  return (
    <TraceCollapsible
      open={expanded}
      onOpenChange={(next) => setManual(next)}
      data-testid="collaboration-group"
      data-group-id={activity.id}
    >
      <TraceCollapsibleTrigger>
        <TraceLine status={vm.traceStatus}>
          <TraceIcon>
            <TraceStatusGlyph status={vm.traceStatus} fallback={<Layers />} />
          </TraceIcon>
          <TraceTitle>{vm.title}</TraceTitle>
          <TraceDescription>{vm.description}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="flex flex-col gap-2">
        <Trace>{children}</Trace>
        {activity.error && (
          <p className="break-words text-xs text-destructive">{activity.error}</p>
        )}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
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
  const toolItems = useMemo(() => extractAgentToolTraceItems(act), [act]);
  const stepArtifacts = useMemo(() => extractAgentArtifacts(act), [act]);
  const headerVM = useMemo(() => adaptSubagentHeader(act), [act]);

  const compactTables = compactExecution.presentation.tables;
  const compactFields = compactExecution.presentation.standardFields;
  const compactEntities = compactExecution.presentation.entities;
  const [openTableKey, setOpenTableKey] = useState<string | null>(null);
  const [narrativeExpanded, setNarrativeExpanded] = useState(false);

  const primaryOutcomeBadge = headerPresentation.badges[0];
  const primaryEntity = headerPresentation.entities[0];
  const { stepKey, title: agentTitle, traceStatus, durationLabel, isRunning: isStepRunning } =
    headerVM;

  const hasContent = Boolean(
    narrative ||
      toolItems.length > 0 ||
      compactTables.length > 0 ||
      compactFields.length > 0 ||
      compactEntities.length > 0 ||
      stepArtifacts.length > 0 ||
      act.error ||
      (isStepRunning && compactExecution.structuredInProgress),
  );

  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  useEffect(() => {
    if (focused) setManualOpen(true);
  }, [focused]);
  const isOpen =
    manualOpen ??
    (focused || isStepRunning || headerVM.isFailed || toolItems.length > 0 || Boolean(narrative));

  const isLongNarrative =
    !isStepRunning &&
    Boolean(narrative) &&
    (narrative!.length > 220 || narrative!.split('\n').length > 4);
  const clampNarrative = isLongNarrative && !narrativeExpanded;

  const traceLine = (
    <TraceLine status={traceStatus}>
      <TraceIcon>
        <TraceStatusGlyph status={traceStatus} />
      </TraceIcon>
      <TraceTitle>{agentTitle}</TraceTitle>
      {durationLabel && <TraceDescription>{durationLabel}</TraceDescription>}
    </TraceLine>
  );

  const headerMeta = (
    <div className="flex shrink-0 items-center gap-1.5">
      {primaryOutcomeBadge ? (
        <Badge variant={primaryOutcomeBadge.tone} className="text-[11px]">
          {primaryOutcomeBadge.value}
        </Badge>
      ) : primaryEntity?.status ? (
        <Badge variant={primaryEntity.tone} className="text-[11px]">
          {primaryEntity.status}
        </Badge>
      ) : null}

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
          className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/step:opacity-100 focus-visible:opacity-100"
        >
          <ExternalLink className="h-3 w-3 shrink-0" />
          <span className="hidden sm:inline">详情</span>
        </Button>
      )}
    </div>
  );

  if (!hasContent) {
    return (
      <div
        ref={itemRef}
        data-activity-id={act.id}
        data-activity-focused={focused ? 'true' : 'false'}
        data-testid={`subagent-step-${stepKey}`}
        className={cn(
          'group/step flex min-w-0 items-center justify-between gap-2 rounded-md py-0.5',
          focused && 'bg-accent/50 px-1.5 -mx-1.5',
        )}
      >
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
          className="flex min-w-0 items-center text-left"
        >
          {traceLine}
        </button>
        {headerMeta}
      </div>
    );
  }

  return (
    <div
      ref={itemRef}
      data-activity-id={act.id}
      data-activity-focused={focused ? 'true' : 'false'}
      data-testid={`subagent-step-${stepKey}`}
      className={cn(
        'group/step min-w-0 rounded-md',
        focused && 'bg-accent/40 px-1.5 py-1 -mx-1.5',
      )}
    >
      <TraceCollapsible
        open={isOpen}
        onOpenChange={(next) => {
          onUserInteract();
          setManualOpen(next);
          if (next) {
            onSelectAgentActivity(act);
          }
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:flex-nowrap">
          <TraceCollapsibleTrigger
            data-testid={`report-node-${act.nodeId ?? act.id}`}
            data-activity-focused={focused ? 'true' : 'false'}
            data-invocation-id={act.invocationId}
            data-status={act.status}
            className="min-h-[32px] sm:min-h-0"
          >
            {traceLine}
          </TraceCollapsibleTrigger>
          {headerMeta}
        </div>

        <TraceCollapsibleContent className="flex flex-col gap-3 text-sm">
          {/* Nested Tool Trace (exact official shadcn/ui Subagent pattern) */}
          {toolItems.length > 0 && (
            <ToolCallInlineStrip
              tools={toolItems}
              stepKey={stepKey}
              mode="business"
              onInteract={onUserInteract}
            />
          )}

          {/* Subagent Narrative / Result */}
          {narrative ? (
            <div className="min-w-0 space-y-1">
              <div
                className={cn(
                  'min-w-0 text-sm leading-relaxed text-muted-foreground',
                  clampNarrative && 'line-clamp-3',
                )}
              >
                <MarkdownContent
                  content={narrative}
                  isAnimating={act.status === 'running'}
                  className="text-[var(--muted-foreground)]"
                />
              </div>
              {isLongNarrative && (
                <button
                  type="button"
                  data-testid={`toggle-step-narrative-${stepKey}`}
                  onClick={() => {
                    onUserInteract();
                    setNarrativeExpanded((v) => !v);
                  }}
                  className="text-xs font-medium text-foreground/80 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {narrativeExpanded ? '收起' : '展开全文'}
                </button>
              )}
            </div>
          ) : compactExecution.structuredInProgress && act.status === 'running' ? (
            <p className="text-xs text-muted-foreground">正在整理核验结论…</p>
          ) : null}

          {/* Schema-driven Compact Incremental Evidence Tables */}
          {compactTables.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {compactTables.map((tbl) => {
                  const isTableOpen = openTableKey === tbl.key;
                  return (
                    <Button
                      key={tbl.key}
                      type="button"
                      variant={isTableOpen ? 'outline' : 'ghost'}
                      size="sm"
                      data-testid={`agent-table-toggle-${stepKey}-${tbl.rawKey ?? tbl.key}`}
                      aria-expanded={isTableOpen}
                      onClick={() => {
                        onUserInteract();
                        setOpenTableKey((prev) => (prev === tbl.key ? null : tbl.key));
                      }}
                      className="h-6 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <Table2 className="h-3 w-3 shrink-0" />
                      <span>
                        {tbl.label}（{tbl.rows.length} 条）
                      </span>
                    </Button>
                  );
                })}
              </div>

              {compactTables
                .filter((tbl) => tbl.key === openTableKey)
                .map((tbl) => (
                  <div
                    key={`${tbl.key}-panel`}
                    data-testid={`agent-table-panel-${stepKey}-${tbl.rawKey ?? tbl.key}`}
                    className="overflow-x-auto rounded-lg border border-border bg-background"
                  >
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow>
                          {tbl.columns.map((col) => (
                            <TableHead
                              key={col.key}
                              className="h-7 whitespace-nowrap px-2.5 text-[11px] font-medium text-muted-foreground"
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
                                className="max-w-[220px] break-words px-2.5 py-1.5 text-xs text-foreground"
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

          {/* Explicit Compact-Surface Business Fields */}
          {compactFields.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {compactFields.map((field) => (
                <span key={field.key} className="inline-flex items-center gap-1">
                  <span>{field.label}</span>
                  <span className="font-medium tabular-nums text-foreground">{field.value}</span>
                </span>
              ))}
            </div>
          )}

          {/* Explicit Compact-Surface Entities */}
          {compactEntities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {compactEntities.map((entity) => (
                <Badge
                  key={`${entity.entityType}-${entity.entityId}`}
                  variant="outline"
                  className="gap-1.5 font-normal"
                >
                  <span className="font-mono font-medium text-foreground">{entity.entityId}</span>
                  <span className="text-muted-foreground">{entity.title}</span>
                  {entity.status && (
                    <span className="text-foreground/80">· {entity.status}</span>
                  )}
                </Badge>
              ))}
            </div>
          )}

          {/* Direct Step Artifacts */}
          {stepArtifacts.length > 0 && (
            <div className="space-y-1">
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
            <p className="break-words text-xs text-destructive [overflow-wrap:anywhere]">
              {act.error}
            </p>
          )}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </div>
  );
}

/**
 * Multi-Agent Collaboration Timeline built directly on verbatim official shadcn/ui AI Elements Trace + Subagent.
 * Business data mapping lives in adapters/agent-trace-adapter.ts; DOM structure, spacing, guide line,
 * collapsible transitions, and running shimmer come directly from protected components/ui/upstream/trace.tsx.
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
  const headerVM = useMemo(
    () =>
      adaptWorkflowTraceHeader({
        workflowName: resolvedWorkflowName,
        status,
        isRunning,
        activeStepLabel,
        countLabel: summary.countLabel,
      }),
    [resolvedWorkflowName, status, isRunning, activeStepLabel, summary.countLabel],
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
        if (!isMeaningfulHandoff(act)) return null;
        return (
          <div
            key={act.id}
            ref={(el) => {
              itemRefs.current[act.id] = el;
            }}
            data-activity-id={act.id}
            data-activity-focused={focused ? 'true' : 'false'}
          >
            <button
              type="button"
              data-testid={`activity-handoff-${act.edgeId}`}
              onClick={() => {
                handleUserInteract();
                onSelectHandoff(act.edgeId);
              }}
              className={cn(
                'flex w-fit max-w-full min-w-0 items-center text-left rounded-md',
                focused && 'bg-accent/50 px-1.5 -mx-1.5',
              )}
            >
              <TraceLine>
                <TraceIcon>
                  <GitBranch />
                </TraceIcon>
                <TraceTitle>命中分支 · {act.edgeLabel}</TraceTitle>
              </TraceLine>
            </button>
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
              <div className="flex flex-wrap items-center gap-2">
                <TraceLine>
                  <TraceIcon>
                    <UserCheck />
                  </TraceIcon>
                  <TraceTitle>{act.actor.name}</TraceTitle>
                </TraceLine>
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
    <Trace data-testid={`run-activity-timeline-${runId}`}>
      <TraceCollapsible
        open={expanded}
        onOpenChange={(next) => {
          if (!summary.hasPendingHuman) {
            setManualExpanded(next);
          }
        }}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <TraceCollapsibleTrigger
            data-testid="subagent-trace-toggle"
            disabled={summary.hasPendingHuman}
          >
            <TraceLine status={headerVM.status}>
              <TraceIcon>
                <TraceStatusGlyph status={headerVM.status} />
              </TraceIcon>
              <TraceTitle
                data-testid="timeline-workflow-title"
                className="min-w-[5.5rem] max-w-[9rem] sm:min-w-0 sm:max-w-none"
              >
                {headerVM.title}
              </TraceTitle>
              {headerVM.description && (
                <TraceDescription>{headerVM.description}</TraceDescription>
              )}
            </TraceLine>
          </TraceCollapsibleTrigger>

          {onOpenTopology && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="timeline-open-topology"
              onClick={() => onOpenTopology(runId)}
              title="在右侧工作区查看该工作流执行拓扑"
              aria-label={`查看 ${headerVM.title} 执行拓扑`}
              className="h-6 shrink-0 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <GitBranch className="h-3 w-3 shrink-0" />
              <span className="hidden sm:inline">拓扑</span>
            </Button>
          )}
        </div>

        <TraceCollapsibleContent className="flex flex-col gap-3">
          {rounds.map((roundGroup) => (
            <div
              key={`round-${roundGroup.round}`}
              data-testid={`timeline-round-${roundGroup.round}`}
              className="flex flex-col gap-2"
            >
              {roundGroup.reworkTrigger && (
                <div
                  ref={(el) => {
                    itemRefs.current[roundGroup.reworkTrigger!.id] = el;
                  }}
                  data-activity-id={roundGroup.reworkTrigger.id}
                  data-activity-focused={
                    summary.focusedActivityId === roundGroup.reworkTrigger.id ? 'true' : 'false'
                  }
                >
                  <button
                    type="button"
                    data-testid={`activity-handoff-${roundGroup.reworkTrigger.edgeId}`}
                    onClick={() => {
                      handleUserInteract();
                      onSelectHandoff(roundGroup.reworkTrigger!.edgeId);
                    }}
                    className={cn(
                      'flex w-fit max-w-full min-w-0 items-center text-left rounded-md',
                      summary.focusedActivityId === roundGroup.reworkTrigger.id &&
                        'bg-accent/50 px-1.5 -mx-1.5',
                    )}
                  >
                    <TraceLine>
                      <TraceIcon>
                        <RotateCcw />
                      </TraceIcon>
                      <TraceTitle>
                        触发返工
                        {roundGroup.reworkTrigger.edgeLabel
                          ? ` · ${roundGroup.reworkTrigger.edgeLabel}`
                          : ''}
                      </TraceTitle>
                    </TraceLine>
                  </button>
                </div>
              )}

              {showRoundHeaders && (
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    {roundGroup.label}
                  </span>
                  <span className="h-px flex-1 bg-border/70" />
                </div>
              )}

              <Trace>{roundGroup.activities.map(renderActivity)}</Trace>
            </div>
          ))}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
