import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Bot, GitBranch } from 'lucide-react';
import type {
  ArtifactRefDto,
  ExecutionEvent,
  HumanTaskDto,
  RunSnapshot,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { studioApi } from '@/lib/api';
import { useRuntimeStore } from '@/stores/runtime-store';
import { BusinessResultCard } from './activity/BusinessResultCard';
import { RunActivityTimeline } from './activity/RunActivityTimeline';
import { projectRunActivities, type RunActivity } from './run-activity-projection';

export interface AgentReportCardProps {
  messageId?: string;
  runId: string | null;
  dsl?: WorkflowDSL | null;
  fallbackContent?: string;
  isActiveRun: boolean;
  pendingHumanTasks?: HumanTaskDto[];
  actionBarSlot?: ReactNode;
  onFocusNode?: (nodeId: string, runId: string, attempt?: number) => void;
  onInspectNode: (nodeId: string, runId: string, label?: string) => void;
  onFocusEdge?: (edgeId: string, runId: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

export function AgentReportCardView({
  runId,
  snapshot,
  events = [],
  outputJson,
  dsl,
  fallbackContent,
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
  snapshot: RunSnapshot | null;
  events?: ExecutionEvent[];
  outputJson?: Record<string, unknown> | null;
  dsl: WorkflowDSL | null;
  fallbackContent?: string;
  pendingHumanTasks?: HumanTaskDto[];
  actionBarSlot?: ReactNode;
  onFocusNode?: (nodeId: string, runId: string, attempt?: number) => void;
  onInspectNode: (nodeId: string, runId: string, label?: string) => void;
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
    !snapshot || snapshot.status === 'running' || snapshot.status === 'pending';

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
      onFocusNode(act.nodeId, runId, act.attempt);
    } else {
      onInspectNode(act.nodeId, runId, act.actor.name);
    }
  };

  return (
    <div data-testid={`agent-report-${runId}`} className="group space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)]">
            <Bot className="h-3.5 w-3.5 text-[var(--primary)]" />
          </div>
          <span className="font-medium text-[var(--foreground)]">协作助手</span>
          {snapshot && snapshot.status !== 'completed' && (
            <StatusBadge status={snapshot.status} />
          )}
        </div>

        <div className="flex items-center gap-1 opacity-80 transition-opacity group-hover:opacity-100">
          {actionBarSlot}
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

      {snapshot?.status === 'failed' && snapshot.error && (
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
        onSelectAgentActivity={handleSelectAgentActivity}
        onInspectNode={(nodeId, label) => onInspectNode(nodeId, runId, label)}
        onSelectHandoff={(edgeId) => onFocusEdge?.(edgeId, runId)}
        onSelectArtifact={(art) => onSelectArtifact(art, runId)}
        onResolveHumanTask={onResolveHumanTask}
      />
    </div>
  );
}

/**
 * 消息入口容器：
 * - 复用 TanStack Query ['run-snapshot', runId] 与 ['run-events', runId] 缓存
 * - 由 projectRunActivities + BusinessResultCard 驱动多智能体协作时间线与真实业务结果
 */
export function AgentReportCard(props: AgentReportCardProps) {
  const liveSnapshot = useRuntimeStore((s) => s.snapshot);
  const useLive = Boolean(
    props.isActiveRun && props.runId && liveSnapshot?.runId === props.runId,
  );

  const historyQuery = useQuery({
    queryKey: ['run-snapshot', props.runId],
    queryFn: () => studioApi.getRunSnapshot(props.runId!),
    enabled: Boolean(props.runId),
  });

  const eventsQuery = useQuery({
    queryKey: ['run-events', props.runId],
    queryFn: async () => {
      const res = await studioApi.getRunEvents(props.runId!, 0);
      return res.events;
    },
    enabled: Boolean(props.runId),
  });

  const snapshot = useLive ? liveSnapshot : (historyQuery.data?.snapshot ?? null);
  const dsl = props.dsl ?? historyQuery.data?.dsl ?? null;
  const outputJson = historyQuery.data?.run?.outputJson ?? null;
  const events = eventsQuery.data ?? [];

  return (
    <AgentReportCardView
      runId={props.runId}
      snapshot={snapshot}
      events={events}
      outputJson={outputJson}
      dsl={dsl}
      fallbackContent={props.fallbackContent}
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
