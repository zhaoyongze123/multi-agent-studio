import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { HumanTaskForm } from '../components/composite/HumanTaskForm.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { AnimatedBackgroundIndicator } from '@/components/patterns/AnimatedBackgroundIndicator';
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { MasterDetailLayout } from '../components/patterns/MasterDetailLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { studioApi } from '../lib/api.ts';
import { MOTION_TRANSITION } from '../lib/motion.ts';
import { cn } from '../lib/utils.ts';

export function InboxPage() {
  const queryClient = useQueryClient();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: () => studioApi.listHumanTasks(),
    refetchInterval: (query) => {
      const hasPending = (query.state.data?.tasks ?? []).some((t) => t.status === 'pending');
      return hasPending ? 5_000 : 15_000;
    },
    refetchIntervalInBackground: false,
  });

  const tasks = useMemo(() => tasksQuery.data?.tasks ?? [], [tasksQuery.data?.tasks]);
  const pendingTasks = useMemo(() => tasks.filter((t) => t.status === 'pending'), [tasks]);
  const resolvedTasks = useMemo(() => tasks.filter((t) => t.status !== 'pending'), [tasks]);

  useEffect(() => {
    if (selectedTaskId && tasks.some((t) => t.taskId === selectedTaskId)) {
      return;
    }
    setSelectedTaskId(pendingTasks[0]?.taskId ?? resolvedTasks[0]?.taskId ?? null);
  }, [pendingTasks, resolvedTasks, selectedTaskId, tasks]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.taskId === selectedTaskId) ?? null,
    [selectedTaskId, tasks],
  );

  return (
    <ContentLayout
      title="待办中心"
      badge={
        pendingTasks.length > 0 ? (
          <StatusBadge status="waiting_human" label={`${pendingTasks.length} 项待处理`} />
        ) : undefined
      }
      maxWidth="6xl"
    >
      {tasksQuery.isError && (
        <ErrorState error={tasksQuery.error} onRetry={() => void tasksQuery.refetch()} />
      )}

      {tasksQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6 text-emerald-500" />}
          title="当前没有待处理的人工任务"
          description="当工作流运行到人工确认或超限异常介入节点时，待办将自动出现在这里。"
        />
      ) : (
        <MasterDetailLayout
          master={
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
                      onClick={() => setSelectedTaskId(task.taskId)}
                      className={cn(
                        'interactive-surface relative w-full rounded-lg border p-2.5 text-left text-xs',
                        selectedTask?.taskId === task.taskId
                          ? 'border-[var(--primary)] bg-transparent'
                          : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
                      )}
                    >
                      <AnimatedBackgroundIndicator
                        active={selectedTask?.taskId === task.taskId}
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
                      onClick={() => setSelectedTaskId(task.taskId)}
                      className={cn(
                        'interactive-surface relative w-full rounded-lg border p-2.5 text-left text-xs',
                        selectedTask?.taskId === task.taskId
                          ? 'border-[var(--primary)] bg-transparent'
                          : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
                      )}
                    >
                      <AnimatedBackgroundIndicator
                        active={selectedTask?.taskId === task.taskId}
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
          }
          detail={
            <TransitionPanel
              activeIndex={selectedTask ? 1 : 0}
              transition={MOTION_TRANSITION.normal}
            >
              <EmptyState key="empty" title="请选择一条人工任务" />
              {selectedTask ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold">{selectedTask.nodeLabel}</h2>
                        <StatusBadge status={selectedTask.status} />
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                        Run: {selectedTask.runId} · 第 {selectedTask.attempt} 轮
                      </div>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/executions/${selectedTask.runId}`}>
                        查看执行详情 <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>

                  {selectedTask.status === 'pending' ? (
                    <HumanTaskForm
                      task={selectedTask}
                      onResolve={async (taskId, response) => {
                        await studioApi.resolveHumanTask(taskId, response);
                        await queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
                        await queryClient.invalidateQueries({ queryKey: ['runs'] });
                      }}
                    />
                  ) : (
                    <div className="space-y-2 text-xs">
                      <p className="text-[var(--muted-foreground)]">{selectedTask.prompt}</p>
                      {selectedTask.response && (
                        <pre className="overflow-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-3 font-mono text-[11px]">
                          {JSON.stringify(selectedTask.response, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div key="empty-detail" />
              )}
            </TransitionPanel>
          }
        />
      )}
    </ContentLayout>
  );
}
