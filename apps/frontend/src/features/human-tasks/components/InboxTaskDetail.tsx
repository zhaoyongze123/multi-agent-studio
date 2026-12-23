import { ExternalLink } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import type { HumanTaskDto } from '@studio/contracts';
import { HumanTaskForm } from '@/components/composite/HumanTaskForm';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';

interface InboxTaskDetailProps {
  task: HumanTaskDto;
  onResolve: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

/** 待办详情：待处理任务展示人工介入表单，已处理任务展示原始提示词与响应结果 */
export function InboxTaskDetail({ task, onResolve }: InboxTaskDetailProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">{task.nodeLabel}</h2>
            <StatusBadge status={task.status} />
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            Run: {task.runId} · 第 {task.attempt} 轮
          </div>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/executions/$runId" params={{ runId: task.runId }}>
            查看执行详情 <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      {task.status === 'pending' ? (
        <HumanTaskForm task={task} onResolve={onResolve} />
      ) : (
        <div className="space-y-2 text-xs">
          <p className="text-[var(--muted-foreground)]">{task.prompt}</p>
          {task.response && (
            <pre className="overflow-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-3 font-mono text-[11px]">
              {JSON.stringify(task.response, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
