import { useMemo, type ReactNode } from 'react';
import { AlertCircle, GitBranch } from 'lucide-react';
import type {
  ArtifactRefDto,
  ExecutionEvent,
  HumanTaskDto,
  ResourceAvatarDto,
  RunSnapshot,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  extractEntityCitationsFromOutput,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { useRunData } from '@/hooks/useRunStream';
import type { AgentItem } from '@/lib/api';
import { formatDurationMs, formatFullTimestamp, formatMessageTime } from '@/lib/format-time';
import { BusinessResultCard } from './activity/BusinessResultCard';
import { RunActivityTimeline } from './activity/RunActivityTimeline';
import { extractBusinessCopyText } from './copy-text';
import { projectRunActivities, type AgentRunActivity } from './run-activity-projection';

export { extractBusinessCopyText };

export interface AgentReportCardProps {
  messageId?: string;
  applicationName?: string;
  applicationAvatar?: ResourceAvatarDto | null;
  workflowName?: string | null;
  agentCatalog?: Map<string, AgentItem>;
  runId: string | null;
  dsl?: WorkflowDSL | null;
  fallbackContent?: string;
  createdAt?: string;
  isActiveRun: boolean;
  /** 当嵌入统一有序 Message Parts 流时，仅渲染协作时间线与异常反馈，不重复渲染身份头、业务结果与操作栏 */
  embeddedInOrderedParts?: boolean;
  pendingHumanTasks?: HumanTaskDto[];
  actionBarSlot?: ReactNode;
  renderActionBar?: (snapshot: RunSnapshot | null) => ReactNode;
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
  onDownloadArtifact?: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

export function AgentReportCardView({
  runId,
  applicationName,
  applicationAvatar,
  workflowName,
  agentCatalog,
  snapshot,
  events = [],
  outputJson,
  dsl,
  fallbackContent,
  createdAt,
  embeddedInOrderedParts = false,
  pendingHumanTasks = [],
  actionBarSlot,
  renderActionBar,
  onFocusNode,
  onInspectNode,
  onFocusEdge,
  onSelectArtifact,
  onDownloadArtifact,
  onOpenTopology,
  onResolveHumanTask,
}: {
  runId: string | null;
  applicationName?: string;
  applicationAvatar?: ResourceAvatarDto | null;
  workflowName?: string | null;
  agentCatalog?: Map<string, AgentItem>;
  snapshot: RunSnapshot | null;
  events?: ExecutionEvent[];
  outputJson?: Record<string, unknown> | null;
  dsl: WorkflowDSL | null;
  fallbackContent?: string;
  createdAt?: string;
  embeddedInOrderedParts?: boolean;
  pendingHumanTasks?: HumanTaskDto[];
  actionBarSlot?: ReactNode;
  renderActionBar?: (snapshot: RunSnapshot | null) => ReactNode;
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
  onDownloadArtifact?: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}) {
  const activities = useMemo(
    () =>
      projectRunActivities({
        runId,
        events,
        dsl,
        pendingHumanTasks,
        snapshot,
      }),
    [runId, events, dsl, pendingHumanTasks, snapshot],
  );

  const resolvedOutput = outputJson ?? snapshot?.output ?? null;

  const citations = useMemo<SourceCitationItem[]>(() => {
    if (embeddedInOrderedParts || !snapshot) return [];
    const items: SourceCitationItem[] = [];
    const nodeLabels = new Map((dsl?.nodes ?? []).map((n) => [n.id, n.label || n.id]));

    const latestByName = new Map<string, ArtifactRefDto>();
    for (const art of snapshot.artifacts ?? []) {
      const prev = latestByName.get(art.name);
      if (!prev || art.version >= prev.version) {
        latestByName.set(art.name, art);
      }
    }
    for (const art of latestByName.values()) {
      items.push({
        id: `artifact:${art.artifactId}`,
        index: items.length + 1,
        kind: 'artifact',
        label: art.name,
        detail: `v${art.version}`,
        targetId: art.artifactId,
        runId: runId ?? undefined,
      });
    }

    for (const [nodeId, nodeState] of Object.entries(snapshot.nodes ?? {})) {
      if (nodeState.status !== 'succeeded') continue;
      const dslNode = dsl?.nodes.find((n) => n.id === nodeId);
      if (
        dslNode &&
        (dslNode.type === 'start' || dslNode.type === 'end' || dslNode.type === 'condition')
      ) {
        continue;
      }
      items.push({
        id: `execution:${nodeId}:${nodeState.currentAttempt}`,
        index: items.length + 1,
        kind: 'execution',
        label: nodeLabels.get(nodeId) ?? nodeId,
        detail: `第 ${nodeState.currentAttempt} 轮`,
        targetId: nodeId,
        runId: runId ?? undefined,
        attempt: nodeState.currentAttempt,
      });
    }

    const entityCitations = extractEntityCitationsFromOutput(
      resolvedOutput,
      runId ?? undefined,
      items.length + 1,
    );
    items.push(...entityCitations);

    return items.slice(0, 8);
  }, [embeddedInOrderedParts, snapshot, dsl, resolvedOutput, runId]);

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

  const handleSelectAgentActivity = (act: AgentRunActivity) => {
    if (!act.nodeId) return;
    if (onFocusNode) {
      onFocusNode(act.nodeId, runId, act.attempt, act.invocationId);
    } else {
      onInspectNode(act.nodeId, runId, act.actor.name, act.attempt, act.invocationId);
    }
  };

  if (embeddedInOrderedParts) {
    return (
      <div data-testid={`agent-report-${runId}`} className="space-y-2">
        <RunActivityTimeline
          runId={runId}
          workflowName={workflowName ?? dsl?.meta.name ?? null}
          activities={activities}
          isRunning={isRunning}
          status={snapshot?.status}
          dsl={dsl}
          actorSnapshots={snapshot?.actorSnapshots}
          agentCatalog={agentCatalog}
          onSelectAgentActivity={handleSelectAgentActivity}
          onInspectNode={(nodeId, label, attempt, invocationId) =>
            onInspectNode(nodeId, runId, label, attempt, invocationId)
          }
          onSelectHandoff={(edgeId) => onFocusEdge?.(edgeId, runId)}
          onSelectArtifact={(art) => onSelectArtifact(art, runId)}
          onDownloadArtifact={
            onDownloadArtifact ? (art) => onDownloadArtifact(art, runId) : undefined
          }
          onOpenTopology={onOpenTopology}
          onResolveHumanTask={onResolveHumanTask}
        />

        {(snapshot?.status === 'failed' || snapshot?.status === 'cancel_failed') &&
          snapshot.error && (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/5 px-3 py-2 text-xs text-[var(--destructive)]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-words [overflow-wrap:anywhere]">{snapshot.error}</span>
            </div>
          )}
      </div>
    );
  }

  return (
    <div data-testid={`agent-report-${runId}`} className="group space-y-3">
      {/* 1. 协作身份头 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <ResourceAvatar
            avatar={applicationAvatar}
            name={applicationName ?? dsl?.meta.name ?? '执行结果'}
            fallbackIcon="layers"
            size="xs"
            shape="circle"
          />
          <span className="break-words font-medium text-[var(--foreground)]">
            {applicationName ?? dsl?.meta.name ?? '执行结果'}
          </span>
          {timeLabel && (
            <span
              title={fullTimeTitle}
              className="shrink-0 text-[11px] tabular-nums text-[var(--muted-foreground)]"
            >
              {timeLabel}
              {durationLabel ? ` · 耗时 ${durationLabel}` : ''}
            </span>
          )}
          {snapshot && snapshot.status !== 'completed' && <StatusBadge status={snapshot.status} />}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onOpenTopology(runId)}
          className="h-7 shrink-0 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">执行拓扑</span>
          <span className="sm:hidden">拓扑</span>
        </Button>
      </div>

      {isRunning && activities.length === 0 && fallbackContent && (
        <MarkdownContent content={fallbackContent} isAnimating />
      )}

      {/* 2. 多 Agent 协作过程（运行时自动展开，完成后收敛可折叠） */}
      <RunActivityTimeline
        runId={runId}
        workflowName={workflowName ?? dsl?.meta.name ?? null}
        activities={activities}
        isRunning={isRunning}
        status={snapshot?.status}
        dsl={dsl}
        actorSnapshots={snapshot?.actorSnapshots}
        agentCatalog={agentCatalog}
        onSelectAgentActivity={handleSelectAgentActivity}
        onInspectNode={(nodeId, label, attempt, invocationId) =>
          onInspectNode(nodeId, runId, label, attempt, invocationId)
        }
        onSelectHandoff={(edgeId) => onFocusEdge?.(edgeId, runId)}
        onSelectArtifact={(art) => onSelectArtifact(art, runId)}
        onDownloadArtifact={
          onDownloadArtifact ? (art) => onDownloadArtifact(art, runId) : undefined
        }
        onOpenTopology={onOpenTopology}
        onResolveHumanTask={onResolveHumanTask}
      />

      {/* 异常诊断反馈 */}
      {(snapshot?.status === 'failed' || snapshot?.status === 'cancel_failed') &&
        snapshot.error && (
          <div className="flex items-start gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/5 px-3 py-2 text-xs text-[var(--destructive)]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-words [overflow-wrap:anywhere]">{snapshot.error}</span>
          </div>
        )}

      {/* 3. 结构化业务结果、交付产物与真实引用来源 */}
      {snapshot?.status === 'completed' && (
        <BusinessResultCard
          output={resolvedOutput}
          dsl={dsl}
          runId={runId}
          artifacts={snapshot.artifacts}
          citations={citations}
          onSelectArtifact={(art) => onSelectArtifact(art, runId)}
          onDownloadArtifact={
            onDownloadArtifact ? (art) => onDownloadArtifact(art, runId) : undefined
          }
          onOpenTopology={onOpenTopology}
          onSelectCitation={(citation) => {
            if (citation.kind === 'node' || citation.kind === 'execution') {
              onInspectNode(
                citation.targetId,
                runId,
                citation.label,
                citation.attempt,
                citation.invocationId,
              );
            } else if (citation.kind === 'artifact') {
              const found = (snapshot.artifacts ?? []).find(
                (a) => a.artifactId === citation.targetId,
              );
              if (found) onSelectArtifact(found, runId);
            }
          }}
        />
      )}

      {/* 4. 统一消息操作栏 */}
      {(renderActionBar ? renderActionBar(snapshot) : actionBarSlot) && (
        <div className="flex items-center gap-1 pt-0.5">
          {renderActionBar ? renderActionBar(snapshot) : actionBarSlot}
        </div>
      )}
    </div>
  );
}

/**
 * 消息入口容器：统一通过 useRunData(runId) 消费 TanStack Query 运行态缓存（零全局 Store 分裂、零隐式侧信道）。
 */
export function AgentReportCard(props: AgentReportCardProps) {
  const runData = useRunData(props.runId, {
    live: props.isActiveRun,
    includeEvents: false,
  });

  const dsl = props.dsl ?? runData.dsl;
  const outputJson = runData.runRecord?.outputJson ?? null;
  const humanTasks = useMemo(
    () => (props.pendingHumanTasks?.length ? props.pendingHumanTasks : runData.humanTasks),
    [props.pendingHumanTasks, runData.humanTasks],
  );

  return (
    <AgentReportCardView
      runId={props.runId}
      applicationName={props.applicationName}
      applicationAvatar={props.applicationAvatar}
      workflowName={props.workflowName}
      agentCatalog={props.agentCatalog}
      snapshot={runData.snapshot}
      events={runData.events}
      outputJson={outputJson}
      dsl={dsl}
      fallbackContent={props.fallbackContent}
      createdAt={props.createdAt}
      embeddedInOrderedParts={props.embeddedInOrderedParts}
      pendingHumanTasks={humanTasks}
      actionBarSlot={props.actionBarSlot}
      renderActionBar={props.renderActionBar}
      onFocusNode={props.onFocusNode}
      onInspectNode={props.onInspectNode}
      onFocusEdge={props.onFocusEdge}
      onSelectArtifact={props.onSelectArtifact}
      onDownloadArtifact={props.onDownloadArtifact}
      onOpenTopology={props.onOpenTopology}
      onResolveHumanTask={props.onResolveHumanTask}
    />
  );
}
