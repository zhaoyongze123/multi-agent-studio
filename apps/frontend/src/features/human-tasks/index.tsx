import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { MasterDetailLayout } from '@/components/patterns/MasterDetailLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { MOTION_TRANSITION } from '@/lib/motion';
import { InboxTaskDetail } from './components/InboxTaskDetail';
import { InboxTaskList } from './components/InboxTaskList';
import { useHumanTasksQuery, useResolveHumanTask } from './queries';

/**
 * 待办中心页面入口：负责任务列表查询与选中态维护，
 * 主列表与详情面板由 components 拆分承担。
 */
export function InboxPage() {
  const tasksQuery = useHumanTasksQuery();
  const resolveHumanTask = useResolveHumanTask();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const tasks = useMemo(() => tasksQuery.data?.tasks ?? [], [tasksQuery.data?.tasks]);
  const pendingTasks = useMemo(() => tasks.filter((t) => t.status === 'pending'), [tasks]);
  const resolvedTasks = useMemo(() => tasks.filter((t) => t.status !== 'pending'), [tasks]);

  // 选中项失效（任务被处理或列表刷新）时自动回退到首个待处理或已处理任务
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
    <AdminPageFrame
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
            <InboxTaskList
              pendingTasks={pendingTasks}
              resolvedTasks={resolvedTasks}
              selectedTaskId={selectedTask?.taskId ?? null}
              onSelect={setSelectedTaskId}
            />
          }
          detail={
            <TransitionPanel
              activeIndex={selectedTask ? 1 : 0}
              transition={MOTION_TRANSITION.normal}
            >
              <EmptyState key="empty" title="请选择一条人工任务" />
              {selectedTask ? (
                <InboxTaskDetail task={selectedTask} onResolve={resolveHumanTask} />
              ) : (
                <div key="empty-detail" />
              )}
            </TransitionPanel>
          }
        />
      )}
    </AdminPageFrame>
  );
}
