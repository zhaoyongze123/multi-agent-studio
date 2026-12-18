import { useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bot, GitBranch } from 'lucide-react';
import type { ArtifactRefDto, ExecutionEvent, HumanTaskDto, RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { catchUpSnapshotWithEvents, mergeExecutionEvents } from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { formatDurationMs, formatFullTimestamp, formatMessageTime } from '@/lib/format-time';
import { useRuntimeStore } from '@/stores/runtime-store';
import { BusinessResultCard } from './activity/BusinessResultCard';
import { RunActivityTimeline } from './activity/RunActivityTimeline';
import { extractBusinessCopyText } from './copy-text';
import { projectRunActivities, type RunActivity } from './run-activity-projection';

export { extractBusinessCopyText };

export interface AgentReportCardProps {
  messageId?: string;
  applicationName?: string;
  runId: string | null;
  dsl?: WorkflowDSL | null;
  fallbackContent?: string;
  createdAt?: string;
  isActiveRun: boolean;
  pendingHumanTasks?: HumanTaskDto[];
  actionBarSlot?: ReactNode;
  onFocusNode?: (nodeId: string, runId: string, attempt?: number, invocationId?: string) => void;
  onInspectNode: (
    nodeId: string,
    runId: string,
    label?: string,
    attempt?: number,
    invocationId?: string,
  ) => void;
  onFocusEdge?: (edgeId: string, runId: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

// extractBusinessCopyText is imported and re-exported from ./copy-text

export function AgentReportCardView({
  runId,
  applicationName,
  snapshot,
  events = [],
  outputJson,
  dsl,
  fallbackContent,
  createdAt,
  pendingHumanTasks = [],
  actionBarSlot,
  onFocusNode,
  onInspectNode,
  onFocusEdge,
  onSelectArtifact,
  onOpenTopology,
  onResolveHumanTask,
}: {
  runId: string | null;
  applicationName?: string;
  snapshot: RunSnapshot | null;
  events?: ExecutionEvent[];
  outputJson?: Record<string, unknown> | null;
  dsl: WorkflowDSL | null;
  fallbackContent?: string;
  createdAt?: string;
  pendingHumanTasks?: HumanTaskDto[];
  actionBarSlot?: ReactNode;
  onFocusNode?: (nodeId: string, runId: string, attempt?: number, invocationId?: string) => void;
  onInspectNode: (
    nodeId: string,
    runId: string,
    label?: string,
    attempt?: number,
    invocationId?: string,
  ) => void;
  onFocusEdge?: (edgeId: string, runId: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}) {
  if (!runId) {
    return (
      <div className="py-1">
        <MarkdownContent content={fallbackContent || '收到任务。'} />
      </div>
    );
  }

  const isRunning =
    !snapshot ||
    snapshot.status === 'running' ||
    snapshot.status === 'pending' ||
    snapshot.status === 'cancelling';

  const durationMs =
    snapshot?.startedAt && snapshot?.finishedAt
      ? Math.max(
          0,
          new Date(snapshot.finishedAt).getTime() - new Date(snapshot.startedAt).getTime(),
        )
      : undefined;
  const timeLabel = formatMessageTime(createdAt ?? snapshot?.startedAt);
  const fullTimeTitle = formatFullTimestamp(createdAt ?? snapshot?.startedAt);
  const durationLabel = formatDurationMs(durationMs);

  const activities = projectRunActivities({
    runId,
    events,
    dsl,
    pendingHumanTasks,
    snapshot,
  });

  const resolvedOutput = outputJson ?? snapshot?.output ?? null;

  const handleSelectAgentActivity = (act: RunActivity) => {
    if (!act.nodeId) return;
    if (onFocusNode) {
      onFocusNode(act.nodeId, runId, act.attempt, act.invocationId);
    } else {
      onInspectNode(act.nodeId, runId, act.actor.name, act.attempt, act.invocationId);
    }
  };

  return (
    <div data-testid={`agent-report-${runId}`} className="group space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)]">
            <Bot className="h-3.5 w-3.5 text-[var(--primary)]" />
          </div>
          <span className="font-medium text-[var(--foreground)]">
            {applicationName ?? dsl?.meta.name ?? '执行结果'}
          </span>
          {timeLabel && (
            <span title={fullTimeTitle} className="text-[11px] text-[var(--muted-foreground)]">
              {timeLabel}
              {durationLabel ? ` · 耗时 ${durationLabel}` : ''}
            </span>
          )}
          {snapshot && snapshot.status !== 'completed' && <StatusBadge status={snapshot.status} />}
        </div>

        <div className="flex items-center gap-1 opacity-80 transition-opacity group-hover:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenTopology(runId)}
            className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <GitBranch className="h-3.5 w-3.5" />
            执行拓扑
          </Button>
        </div>
      </div>

      {isRunning && activities.length === 0 && fallbackContent && (
        <MarkdownContent content={fallbackContent} isAnimating />
      )}

      {(snapshot?.status === 'failed' || snapshot?.status === 'cancel_failed') &&
        snapshot.error && (
          <div className="flex items-start gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/5 px-3 py-2 text-xs text-[var(--destructive)]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{snapshot.error}</span>
          </div>
        )}

      {snapshot?.status === 'completed' && (
        <BusinessResultCard
          output={resolvedOutput}
          dsl={dsl}
          artifacts={snapshot.artifacts}
          onSelectArtifact={(art) => onSelectArtifact(art, runId)}
        />
      )}

      <RunActivityTimeline
        runId={runId}
        activities={activities}
        isRunning={isRunning}
        status={snapshot?.status}
        dsl={dsl}
        onSelectAgentActivity={handleSelectAgentActivity}
        onInspectNode={(nodeId, label, attempt, invocationId) =>
          onInspectNode(nodeId, runId, label, attempt, invocationId)
        }
        onSelectHandoff={(edgeId) => onFocusEdge?.(edgeId, runId)}
        onSelectArtifact={(art) => onSelectArtifact(art, runId)}
        onResolveHumanTask={onResolveHumanTask}
      />

      {actionBarSlot && <div className="flex items-center gap-1 pt-0.5">{actionBarSlot}</div>}
    </div>
  );
}

/**
 * 消息入口容器：
 * - 复用 TanStack Query ['run-snapshot', runId] 与 ['run-events', runId] 缓存
 * - 由 projectRunActivities + BusinessResultCard 驱动多智能体协作时间线与真实业务结果
 */
export function AgentReportCard(props: AgentReportCardProps) {
  const queryClient = useQueryClient();
  const liveSnapshot = useRuntimeStore((s) => s.snapshot);
  const useLive = Boolean(props.isActiveRun && props.runId && liveSnapshot?.runId === props.runId);

  const historyQuery = useQuery({
    queryKey: ['run-snapshot', props.runId],
    queryFn: () => studioApi.getRunSnapshot(props.runId!),
    enabled: Boolean(props.runId),
  });

  const eventsQuery = useQuery({
    queryKey: ['run-events', props.runId],
    queryFn: async () => {
      const res = await studioApi.getRunEvents(props.runId!, 0);
      const existing = queryClient.getQueryData<ExecutionEvent[]>(['run-events', props.runId]);
      return mergeExecutionEvents(existing, res.events);
    },
    enabled: Boolean(props.runId) && !props.isActiveRun,
    staleTime: Infinity,
  });

  const historySnapshot = historyQuery.data?.snapshot;
  const cachedEvents = eventsQuery.data;
  const snapshot = useMemo(() => {
    if (useLive) return liveSnapshot;
    return historySnapshot ? catchUpSnapshotWithEvents(historySnapshot, cachedEvents ?? []) : null;
  }, [useLive, liveSnapshot, historySnapshot, cachedEvents]);
  const dsl = props.dsl ?? historyQuery.data?.dsl ?? null;
  const outputJson = historyQuery.data?.run?.outputJson ?? null;
  const events = cachedEvents ?? [];

  return (
    <AgentReportCardView
      runId={props.runId}
      applicationName={props.applicationName}
      snapshot={snapshot}
      events={events}
      outputJson={outputJson}
      dsl={dsl}
      fallbackContent={props.fallbackContent}
      createdAt={props.createdAt}
      pendingHumanTasks={props.pendingHumanTasks}
      actionBarSlot={props.actionBarSlot}
      onFocusNode={props.onFocusNode}
      onInspectNode={props.onInspectNode}
      onFocusEdge={props.onFocusEdge}
      onSelectArtifact={props.onSelectArtifact}
      onOpenTopology={props.onOpenTopology}
      onResolveHumanTask={props.onResolveHumanTask}
    />
  );
}
