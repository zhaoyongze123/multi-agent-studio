import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { Bot, CheckCircle2, CircleDashed, GitBranch, Loader2, UserCheck, XCircle } from 'lucide-react';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { AnimatedBackgroundIndicator } from '@/components/motion-primitives/animated-background';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface TaskProgressListProps {
  dsl: WorkflowDSL;
  snapshot: RunSnapshot | null | undefined;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

function renderStepIcon(status: string, nodeType: string) {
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
  if (nodeType === 'condition') {
    return <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
  if (nodeType === 'agent' || nodeType === 'supervisor') {
    return <Bot className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
  return <CircleDashed className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
}

/**
 * 参考 shadcn/ui AI Elements Task/Queue：按 DSL 节点展示真实 Agent 协作进度与耗时（纯展示组件，无全局 Store 耦合）。
 */
export function TaskProgressList({
  dsl,
  snapshot,
  selectedNodeId,
  onSelectNode,
}: TaskProgressListProps) {
  const nodesRuntime = snapshot?.nodes;

  return (
    <div className="space-y-1.5" data-testid="workspace-task-progress">
      <div className="text-[11px] font-medium text-[var(--muted-foreground)]">协作任务队列</div>
      <div className="space-y-1">
        {dsl.nodes.map((node) => {
          const rt = nodesRuntime?.[node.id];
          const status = rt?.status ?? 'pending';
          const attempts = rt?.attempts ?? [];
          const lastAttempt = attempts[attempts.length - 1];
          const isSelected = selectedNodeId === node.id;

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectNode(node.id)}
              className={cn(
                'interactive-surface relative flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs',
                isSelected
                  ? 'border-[var(--primary)] bg-transparent'
                  : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
              )}
            >
              <AnimatedBackgroundIndicator
                active={isSelected}
                layoutGroupId="task-progress-active"
                transition={MOTION_TRANSITION.layout}
                className="rounded-lg bg-[var(--accent)]"
              />
              <div className="relative z-10 flex min-w-0 items-center gap-2">
                {renderStepIcon(status, node.type)}
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--foreground)]">
                    {node.label}
                  </div>
                  {attempts.length > 0 && (
                    <div className="text-[10px] text-[var(--muted-foreground)]">
                      第 {attempts.length} 轮
                      {lastAttempt?.durationMs !== undefined &&
                        ` · ${(lastAttempt.durationMs / 1000).toFixed(2)}s`}
                    </div>
                  )}
                </div>
              </div>
              {status !== 'pending' && (
                <span className="relative z-10">
                  <StatusBadge status={status} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
