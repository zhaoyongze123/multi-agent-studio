import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { HumanTaskForm } from '../components/composite/HumanTaskForm.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { studioApi } from '../lib/api.ts';

export function InboxPage() {
  const queryClient = useQueryClient();
  const tasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: () => studioApi.listHumanTasks(),
    refetchInterval: 3000,
  });

  const tasks = tasksQuery.data?.tasks ?? [];
  const pendingTasks = tasks.filter((t) => t.status === 'pending');
  const resolvedTasks = tasks.filter((t) => t.status !== 'pending');

  return (
    <ContentLayout title="待办中心" maxWidth="4xl">
      {tasksQuery.isError && (
        <ErrorState error={tasksQuery.error} onRetry={() => void tasksQuery.refetch()} />
      )}

      {tasksQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="space-y-3">
          {pendingTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6 text-emerald-500" />}
              title="当前没有待处理的人工任务"
              description="当工作流运行到人工确认或超限异常介入节点时，待办将自动出现在这里。"
            />
          ) : (
            pendingTasks.map((task) => (
              <Card key={task.taskId} data-testid={`inbox-task-${task.taskId}`}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-orange-500" />
                      {task.nodeLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={task.status} />
                      <Link
                        to={`/executions/${task.runId}`}
                        className="font-mono text-[11px] font-normal text-[var(--primary)] hover:underline"
                      >
                        {task.runId}
                      </Link>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <HumanTaskForm
                    task={task}
                    onResolve={async (taskId, response) => {
                      await studioApi.resolveHumanTask(taskId, response);
                      await queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
                      await queryClient.invalidateQueries({ queryKey: ['runs'] });
                    }}
                  />
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {resolvedTasks.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-[var(--muted-foreground)]">已处理记录</h2>
          {resolvedTasks.slice(0, 8).map((task) => (
            <div
              key={task.taskId}
              className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-xs"
            >
              <span>
                {task.nodeLabel} · <span className="font-mono text-[11px]">{task.runId}</span>
              </span>
              <StatusBadge status={task.status} />
            </div>
          ))}
        </div>
      )}
    </ContentLayout>
  );
}
