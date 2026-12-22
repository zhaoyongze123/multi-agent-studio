import { useQuery, useQueryClient } from '@tanstack/react-query';
import { humanTasksApi } from './api';

export const humanTasksQueryKey = ['human-tasks'] as const;

/** 人工任务列表：存在待处理任务时加快轮询，页面隐藏时不后台刷新 */
export function useHumanTasksQuery() {
  return useQuery({
    queryKey: humanTasksQueryKey,
    queryFn: humanTasksApi.list,
    refetchInterval: (query) => {
      const hasPending = (query.state.data?.tasks ?? []).some((t) => t.status === 'pending');
      return hasPending ? 5_000 : 15_000;
    },
    refetchIntervalInBackground: false,
  });
}

/** 处理人工任务后需同时失效待办列表与执行记录缓存 */
export function useResolveHumanTask() {
  const queryClient = useQueryClient();
  return async (taskId: string, response: Record<string, unknown>) => {
    await humanTasksApi.resolve(taskId, response);
    await queryClient.invalidateQueries({ queryKey: humanTasksQueryKey });
    await queryClient.invalidateQueries({ queryKey: ['runs'] });
  };
}
