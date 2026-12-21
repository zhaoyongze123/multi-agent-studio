import { useMemo } from 'react';
import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  GitBranch,
  Layers,
  Loader2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { AnimatedBackgroundIndicator } from '@/components/motion-primitives/animated-background';
import { selectTraceTreeVM } from '@/features/runtime/view-models';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { useCanvasWorkspace, type ExecutionFocus } from '@/stores/runtime-store';

export interface ExecutionTraceTreeProps {
  dsl: WorkflowDSL;
  snapshot: RunSnapshot | null | undefined;
  focus?: ExecutionFocus | null;
  onSelectNode?: (nodeId: string, attempt?: number, invocationId?: string) => void;
}

function traceIcon(status: string, type: string) {
  if (status === 'running' || status === 'retrying') {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--running)] motion-reduce:animate-none" />;
  }
  if (status === 'succeeded') {
    return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--destructive)]" />;
  }
  if (status === 'waiting_human') {
    return <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />;
  }
  if (type === 'condition') {
    return <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
  if (type === 'agent' || type === 'supervisor') {
    return <Bot className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
  return <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
}

/**
 * 执行轨迹树：基于 selectTraceTreeVM 分层展示节点、轮次、协作组与成员调用轨迹，点击联动焦点与检查器。
 */
export function ExecutionTraceTree({
  dsl,
  snapshot,
  focus: focusProp,
  onSelectNode,
}: ExecutionTraceTreeProps) {
  const workspaceFocus = useCanvasWorkspace((s) => s.focus);
  const focusExecutionTarget = useCanvasWorkspace((s) => s.focusExecutionTarget);
  const focus = focusProp !== undefined ? focusProp : workspaceFocus;

  const nodesVM = useMemo(
    () => selectTraceTreeVM({ dsl, snapshot, focus }),
    [dsl, snapshot, focus],
  );

  const handleSelect = (nodeId: string, attempt?: number, invocationId?: string) => {
    if (onSelectNode) {
      onSelectNode(nodeId, attempt, invocationId);
    } else if (snapshot?.runId) {
      focusExecutionTarget(snapshot.runId, {
        kind: 'node',
        id: nodeId,
        attempt,
        invocationId,
      });
    }
  };

  return (
    <aside
      data-testid="execution-trace-tree"
      className="flex h-full flex-col overflow-hidden bg-[var(--card)]"
    >
      <div className="border-b border-[var(--border)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
        执行轨迹
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5 text-xs">
        {nodesVM.map((node) => (
          <div key={node.nodeId} className="space-y-1">
            <button
              type="button"
              onClick={() => handleSelect(node.nodeId)}
              className={cn(
                'interactive-surface relative flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left',
                node.isSelected
                  ? 'border-[var(--primary)] bg-transparent'
                  : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
              )}
            >
              <AnimatedBackgroundIndicator
                active={node.isSelected}
                layoutGroupId="trace-tree-active"
                transition={MOTION_TRANSITION.layout}
                className="rounded-lg bg-[var(--accent)]"
              />
              <div className="relative z-10 flex min-w-0 items-center gap-2">
                {traceIcon(node.status, node.nodeType)}
                <span className="truncate font-medium text-[var(--foreground)]">{node.label}</span>
              </div>
              {node.status !== 'pending' && (
                <span className="relative z-10">
                  <StatusBadge status={node.status} />
                </span>
              )}
            </button>

            {node.attempts.length > 0 && (
              <div className="ml-3 space-y-1 border-l border-[var(--border)] pl-2.5">
                {node.attempts.map((att) => (
                  <div key={att.attempt} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => handleSelect(node.nodeId, att.attempt)}
                      className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-[11px] text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50"
                    >
                      <span>第 {att.attempt} 轮</span>
                      <span className="flex items-center gap-2 tabular-nums">
                        {att.artifactCount > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <FileText className="h-3 w-3" />
                            {att.artifactCount}
                          </span>
                        )}
                        {att.durationMs !== undefined && (
                          <span>{(att.durationMs / 1000).toFixed(2)}s</span>
                        )}
                      </span>
                    </button>

                    {att.groups.map((group) => (
                      <div
                        key={group.groupId}
                        className="ml-2 space-y-1 border-l border-dashed border-[var(--border)] pl-2"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] text-[var(--muted-foreground)]">
                          <span className="inline-flex items-center gap-1">
                            <Layers className="h-2.5 w-2.5" />
                            {group.mode === 'parallel' ? '并行协作' : '任务委派'}
                          </span>
                          <StatusBadge status={group.status} />
                        </div>
                        {group.members.map((member) => (
                          <button
                            key={member.invocationId}
                            type="button"
                            onClick={() =>
                              handleSelect(member.nodeId, member.attempt, member.invocationId)
                            }
                            className={cn(
                              'flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-1 text-left text-[11px] transition-colors',
                              member.isSelected
                                ? 'bg-[var(--accent)] font-medium text-[var(--foreground)]'
                                : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50',
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {traceIcon(member.status, 'agent')}
                              <span className="truncate">{member.name}</span>
                            </span>
                            {member.durationMs !== undefined && (
                              <span className="shrink-0 tabular-nums text-[10px]">
                                {(member.durationMs / 1000).toFixed(2)}s
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    ))}

                    {att.standaloneInvocations.map((inv) => (
                      <button
                        key={inv.invocationId}
                        type="button"
                        onClick={() => handleSelect(inv.nodeId, inv.attempt, inv.invocationId)}
                        className={cn(
                          'ml-2 flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-1 text-left text-[11px] transition-colors',
                          inv.isSelected
                            ? 'bg-[var(--accent)] font-medium text-[var(--foreground)]'
                            : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {traceIcon(inv.status, 'supervisor')}
                          <span className="truncate">{inv.name}</span>
                        </span>
                        <StatusBadge status={inv.status} />
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}
