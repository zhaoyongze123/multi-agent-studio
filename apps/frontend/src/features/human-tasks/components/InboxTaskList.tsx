import { UserCheck } from 'lucide-react';
import type { HumanTaskDto } from '@studio/contracts';
import { AnimatedBackgroundIndicator } from '@/components/patterns/AnimatedBackgroundIndicator';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface InboxTaskListProps {
  pendingTasks: HumanTaskDto[];
  resolvedTasks: HumanTaskDto[];
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
}

/** 待办中心主列表：按待处理与已处理分组，已处理记录最多展示最近 10 条 */
export function InboxTaskList({
  pendingTasks,
  resolvedTasks,
  selectedTaskId,
  onSelect,
}: InboxTaskListProps) {
  return (
    <div className="space-y-3">
      {pendingTasks.length > 0 && (
        <div className="space-y-1.5">
          <div className="px-1 text-[11px] font-medium text-[var(--muted-foreground)]">
            待处理 ({pendingTasks.length})
          </div>
          {pendingTasks.map((task) => (
            <button
              key={task.taskId}
              type="button"
              data-testid={`inbox-task-${task.taskId}`}
              onClick={() => onSelect(task.taskId)}
              className={cn(
                'interactive-surface relative w-full rounded-lg border p-2.5 text-left text-xs',
                selectedTaskId === task.taskId
                  ? 'border-[var(--primary)] bg-transparent'
                  : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
              )}
            >
              <AnimatedBackgroundIndicator
                active={selectedTaskId === task.taskId}
                layoutGroupId="inbox-master-active"
                transition={MOTION_TRANSITION.layout}
                className="rounded-lg bg-[var(--accent)]"
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium">
                  <UserCheck className="h-3.5 w-3.5 text-[var(--warning)]" />
                  {task.nodeLabel}
                </span>
                <StatusBadge status={task.status} />
              </div>
              <div className="relative z-10 mt-1 truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                {task.runId}
              </div>
            </button>
          ))}
        </div>
      )}

      {resolvedTasks.length > 0 && (
        <div className="space-y-1.5">
          <div className="px-1 text-[11px] font-medium text-[var(--muted-foreground)]">
            已处理记录
          </div>
          {resolvedTasks.slice(0, 10).map((task) => (
            <button
              key={task.taskId}
              type="button"
              onClick={() => onSelect(task.taskId)}
              className={cn(
                'interactive-surface relative w-full rounded-lg border p-2.5 text-left text-xs',
                selectedTaskId === task.taskId
                  ? 'border-[var(--primary)] bg-transparent'
                  : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
              )}
            >
              <AnimatedBackgroundIndicator
                active={selectedTaskId === task.taskId}
                layoutGroupId="inbox-master-active"
                transition={MOTION_TRANSITION.layout}
                className="rounded-lg bg-[var(--accent)]"
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="truncate font-medium">{task.nodeLabel}</span>
                <StatusBadge status={task.status} />
              </div>
              <div className="relative z-10 mt-1 truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                {task.runId}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
