import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Loader2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { ArtifactRefDto, WorkflowRunStatus } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { HumanTaskForm } from '@/components/composite/HumanTaskForm';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useRuntimeStore } from '@/stores/runtime-store';
import { buildExecutionPresentation, isStructuredText } from '../business-presentation';
import type { RunActivity } from '../run-activity-projection';
import { BusinessResultCard } from './BusinessResultCard';

const ActivityMarkdown = memo(MarkdownContent);

export interface RunActivityTimelineProps {
  runId: string;
  activities: RunActivity[];
  isRunning: boolean;
  status?: WorkflowRunStatus;
  dsl?: WorkflowDSL | null;
  onSelectAgentActivity: (activity: RunActivity) => void;
  onInspectNode: (nodeId: string, label?: string, attempt?: number, invocationId?: string) => void;
  onSelectHandoff: (edgeId: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

function CollaborationGroup({
  activity,
  focused,
  children,
}: {
  activity: RunActivity;
  focused: boolean;
  children: ReactNode;
}) {
  const [manual, setManual] = useState<boolean | null>(null);
  useEffect(() => {
    if (focused) setManual(true);
  }, [focused]);
  const members = activity.members ?? [];
  const completed = members.filter((m) => m.status === 'succeeded').length;
  const expanded = manual ?? (focused || activity.status !== 'succeeded');
  return (
    <div data-testid="collaboration-group" data-group-id={activity.id} className="space-y-2">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setManual(!expanded)}
        className="flex items-center gap-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        <span>
          {activity.actor.name} · {completed}/{members.length} 已完成
        </span>
        <StatusBadge status={activity.status} />
      </button>
      {expanded && <div className="space-y-4 border-l border-[var(--border)] pl-3">{children}</div>}
      {activity.error && <p className="text-xs text-[var(--destructive)]">{activity.error}</p>}
    </div>
  );
}

function formatTimelineStatusLabel(
  status: WorkflowRunStatus | undefined,
  isRunning: boolean,
  countLabel: string,
): string {
  if (status === 'waiting_human') return `等待人工处理（${countLabel}）`;
  if (status === 'cancelling') return `正在取消（${countLabel}）`;
  if (status === 'cancel_failed') return `取消失败（${countLabel}）`;
  if (status === 'cancelled') return `已取消（${countLabel}）`;
  if (status === 'failed') return `执行失败（${countLabel}）`;
  if (isRunning || status === 'running' || status === 'pending') {
    return `正在协同处理（${countLabel}）`;
  }
  return `已完成 ${countLabel}`;
}

/**
 * 事件驱动的多智能体协作时间线：
 * - 运行中自动展开，完成后默认折叠但保留完整历史（含多轮返工、工具调用、交接、人工介入、产物）
 * - 与右侧流程图双向联动：Graph 选中节点/连线时自动展开并滚动定位到对应活动项
 */
export function RunActivityTimeline({
  runId,
  activities,
  isRunning,
  status,
  dsl,
  onSelectAgentActivity,
  onInspectNode,
  onSelectHandoff,
  onSelectArtifact,
  onResolveHumanTask,
}: RunActivityTimelineProps) {
  const focus = useRuntimeStore((s) => s.focus);
  const stages = activities.flatMap((a) => (a.kind === 'group' ? (a.members ?? []) : [a]));
  const hasPendingHuman = activities.some(
    (a) => a.kind === 'human' && a.humanTask?.status === 'pending',
  );
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const needsAttention =
    status === 'failed' || status === 'cancel_failed' || status === 'waiting_human';
  const expanded = hasPendingHuman || (manualExpanded ?? (isRunning || needsAttention));
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastScrolledFocusKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setManualExpanded(null);
  }, [runId]);

  useEffect(() => {
    if (!focus || focus.runId !== runId) {
      lastScrolledFocusKeyRef.current = null;
      return;
    }
    const focusKey = `${focus.runId}:${focus.target.kind}:${focus.target.id}:${
      focus.target.kind === 'node' ? (focus.target.attempt ?? '') : ''
    }`;
    if (lastScrolledFocusKeyRef.current === focusKey) return;

    const match = [...stages].reverse().find((act) => {
      if (focus.target.kind === 'activity') return act.id === focus.target.id;
      if (focus.target.kind === 'node') {
        if (act.kind !== 'agent' || act.nodeId !== focus.target.id) return false;
        return focus.target.attempt ? act.attempt === focus.target.attempt : true;
      }
      if (focus.target.kind === 'edge') {
        return act.kind === 'handoff' && act.edgeId === focus.target.id;
      }
      return false;
    });
    if (match) {
      lastScrolledFocusKeyRef.current = focusKey;
      setManualExpanded(true);
      requestAnimationFrame(() => {
        itemRefs.current[match.id]?.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
          block: 'nearest',
        });
      });
    }
  }, [focus, runId, activities]);

  if (activities.length === 0) return null;

  const agentSteps = stages.filter((a) => a.kind === 'agent');
  const uniqueAgentCount = new Set(
    agentSteps.map((a) => (a.actor.role === 'member' ? a.actor.id : a.nodeId)),
  ).size;
  const ownedPartIds = new Set(agentSteps.flatMap((a) => (a.parts ?? []).map((part) => part.id)));
  const countLabel =
    uniqueAgentCount > 0
      ? `${uniqueAgentCount} 个智能体协作步骤`
      : `${activities.length} 项协作活动`;

  const isActivityFocused = (act: RunActivity): boolean => {
    if (!focus || focus.runId !== runId) return false;
    if (focus.target.kind === 'activity') return act.id === focus.target.id;
    if (focus.target.kind === 'node') {
      const target = focus.target;
      const match = [...stages]
        .reverse()
        .find(
          (a) =>
            a.kind === 'agent' &&
            a.nodeId === target.id &&
            (!target.attempt || a.attempt === target.attempt),
        );
      return act.id === match?.id;
    }
    if (focus.target.kind === 'edge') {
      return act.kind === 'handoff' && act.edgeId === focus.target.id;
    }
    return false;
  };

  const renderActivity = (act: RunActivity): ReactNode => {
    const focused = isActivityFocused(act);
    if (act.kind === 'group') {
      return (
        <CollaborationGroup
          key={act.id}
          activity={act}
          focused={(act.members ?? []).some(isActivityFocused)}
        >
          {(act.members ?? []).map(renderActivity)}
        </CollaborationGroup>
      );
    }

    if (act.kind === 'agent') {
      const bodyText = act.content?.trim() ?? '';
      const parts = act.parts ?? [];
      const dslNode = act.nodeId ? dsl?.nodes.find((n) => n.id === act.nodeId) : undefined;
      const outputSchema =
        dslNode && (dslNode.type === 'agent' || dslNode.type === 'supervisor')
          ? dslNode.config.outputSchema
          : undefined;
      const execution = buildExecutionPresentation({
        output: act.output,
        streamingText: bodyText,
        dsl,
        outputSchema,
      });
      const visibleTextParts = parts.flatMap((part) =>
        part.kind === 'text' && !isStructuredText(part.text) ? [part] : [],
      );
      const visibleNarrative =
        visibleTextParts.length > 0
          ? visibleTextParts.map((part) => part.text).join('\n\n')
          : (execution.narrative ?? '');
      const summary = act.summary?.trim();
      const showLegacySummary =
        !execution.output &&
        Boolean(summary) &&
        !isStructuredText(summary) &&
        !visibleNarrative.includes(summary!);
      return (
        <div
          key={act.id}
          ref={(el) => {
            itemRefs.current[act.id] = el;
          }}
          data-activity-id={act.id}
          data-activity-focused={focused ? 'true' : 'false'}
          className={cn(
            'min-w-0 rounded-md px-2 py-1 text-sm transition-colors',
            focused && 'bg-[var(--primary)]/5',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid={`report-node-${act.nodeId ?? act.id}`}
              data-activity-focused={focused ? 'true' : 'false'}
              data-invocation-id={act.invocationId}
              data-status={act.status}
              onClick={() => onSelectAgentActivity(act)}
              className="flex min-w-0 items-center gap-2 text-left"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--muted)]">
                {act.invocationId ? (
                  <span className="text-xs font-semibold text-[var(--foreground)]">
                    {act.ordinal !== undefined
                      ? String(act.ordinal + 1)
                      : act.actor.name.slice(0, 2)}
                  </span>
                ) : (
                  <Bot className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
              </span>
              <span className="truncate font-medium text-[var(--foreground)]">
                {act.actor.name}
                {act.ordinal !== undefined
                  ? ` · 任务 ${act.ordinal + 1}`
                  : act.supervisorTurn !== undefined
                    ? ` · 第 ${act.supervisorTurn} 次决策`
                    : ''}
              </span>
              {act.attempt && act.attempt > 1 && (
                <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[10px] text-[var(--muted-foreground)]">
                  第 {act.attempt} 轮
                </span>
              )}
              <StatusBadge status={act.status} />
            </button>
            <div className="flex shrink-0 items-center gap-2">
              {act.durationMs !== undefined && (
                <span className="text-[11px] text-[var(--muted-foreground)]">
                  {(act.durationMs / 1000).toFixed(2)}s
                </span>
              )}
              {act.nodeId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`inspect-node-${act.nodeId}-${act.attempt ?? 1}`}
                  data-invocation-id={act.invocationId}
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectNode(act.nodeId!, act.actor.name, act.attempt, act.invocationId);
                  }}
                  className="h-6 gap-1 px-1.5 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  <ExternalLink className="h-3 w-3" />
                  查看详情
                </Button>
              )}
            </div>
          </div>
          <div className="ml-9 min-w-0 space-y-2">
            {parts.map((part) => {
              if (part.kind === 'text') {
                // 原始 JSON 流不作为聊天正文展示，由结构化结果块统一呈现
                if (isStructuredText(part.text)) return null;
                return (
                  <ActivityMarkdown
                    key={part.id}
                    content={part.text}
                    isAnimating={act.status === 'running' && part.id === parts.at(-1)?.id}
                  />
                );
              }
              const child = part.activity;
              if (child.kind === 'tool') {
                return (
                  <div
                    key={part.id}
                    data-activity-id={child.id}
                    className="flex min-w-0 items-center gap-2 text-xs text-[var(--muted-foreground)]"
                  >
                    <Wrench className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 break-words">
                      {child.toolName}
                      {child.summary && <span> · {child.summary}</span>}
                    </span>
                    <StatusBadge status={child.status} />
                  </div>
                );
              }
              if (child.kind === 'artifact' && child.artifact) {
                const artifact = child.artifact;
                return (
                  <div key={part.id} onClick={(e) => e.stopPropagation()}>
                    <AttachmentItem
                      compact
                      name={artifact.name}
                      mimeType={artifact.mimeType}
                      sizeBytes={artifact.sizeBytes}
                      version={artifact.version}
                      onPreview={() => onSelectArtifact(artifact)}
                    />
                  </div>
                );
              }
              return null;
            })}
            {visibleTextParts.length === 0 && execution.narrative && (
              <ActivityMarkdown
                content={execution.narrative}
                isAnimating={act.status === 'running'}
              />
            )}
            {execution.output && (
              <BusinessResultCard
                output={execution.output}
                dsl={dsl}
                outputSchema={outputSchema}
                narrative={visibleNarrative || execution.narrative}
                artifacts={[]}
                compact
                testId="agent-activity-result"
              />
            )}
            {execution.structuredInProgress && act.status === 'running' && (
              <p className="text-xs text-[var(--muted-foreground)]">正在生成结构化结果…</p>
            )}
            {showLegacySummary && <ActivityMarkdown content={summary!} />}
            {act.error && (
              <p className="break-words text-xs text-[var(--destructive)]">{act.error}</p>
            )}
          </div>
        </div>
      );
    }

    if (act.kind === 'tool') {
      return (
        <div
          key={act.id}
          ref={(el) => {
            itemRefs.current[act.id] = el;
          }}
          data-activity-id={act.id}
          className="flex items-center justify-between gap-2 rounded-md border border-[var(--border)]/70 bg-[var(--background)] px-2.5 py-1.5 text-[11px]"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--muted-foreground)]">
            <Wrench className="h-3 w-3 shrink-0" />
            <span className="truncate font-mono text-[var(--foreground)]">{act.toolName}</span>
            {act.summary && <span className="truncate">· {act.summary}</span>}
          </span>
          <StatusBadge status={act.status} />
        </div>
      );
    }

    if (act.kind === 'handoff') {
      return (
        <div
          key={act.id}
          ref={(el) => {
            itemRefs.current[act.id] = el;
          }}
          data-testid={`activity-handoff-${act.edgeId ?? act.id}`}
          data-activity-id={act.id}
          data-activity-focused={focused ? 'true' : 'false'}
          onClick={() => act.edgeId && onSelectHandoff(act.edgeId)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && act.edgeId) {
              e.preventDefault();
              onSelectHandoff(act.edgeId);
            }
          }}
          className={cn(
            'flex cursor-pointer items-center justify-between gap-2 rounded-sm py-1 pl-2 text-xs transition-colors',
            focused
              ? 'bg-[var(--primary)]/5 text-[var(--foreground)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <GitBranch className="h-3 w-3 shrink-0" />
            <span className="truncate">{act.actor.name}</span>
            {act.edgeLabel && (
              <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[10px]">
                {act.edgeLabel}
              </span>
            )}
          </span>
          {act.isRework && (
            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-300">
              返工
            </span>
          )}
        </div>
      );
    }

    if (act.kind === 'human') {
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
            <div className="flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--card)]/60 px-2.5 py-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
                {act.actor.name}
              </span>
              <StatusBadge status={act.status} />
            </div>
          )}
        </div>
      );
    }

    if (act.kind === 'artifact' && act.artifact) {
      return (
        <AttachmentItem
          key={act.id}
          compact
          name={act.artifact.name}
          mimeType={act.artifact.mimeType}
          sizeBytes={act.artifact.sizeBytes}
          version={act.artifact.version}
          onPreview={() => onSelectArtifact(act.artifact!)}
        />
      );
    }

    return null;
  };

  return (
    <div data-testid={`run-activity-timeline-${runId}`} className="space-y-2 pt-1">
      <button
        type="button"
        data-testid="subagent-trace-toggle"
        aria-expanded={expanded}
        onClick={() => setManualExpanded(!expanded)}
        disabled={hasPendingHuman}
        className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        {isRunning || status === 'cancelling' ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-3 w-3 animate-spin" />
            {formatTimelineStatusLabel(status, isRunning, countLabel)}
          </span>
        ) : (
          <span>{formatTimelineStatusLabel(status, isRunning, countLabel)}</span>
        )}
      </button>

      {expanded && (
        <div className="space-y-4 border-l border-[var(--border)] pl-3">
          {activities.filter((act) => !ownedPartIds.has(act.id)).map(renderActivity)}
        </div>
      )}
    </div>
  );
}
