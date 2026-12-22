import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { runSnapshotQueryKey } from '@/hooks/useRunStream';
import { executionsApi } from './api';

export const runsQueryKey = ['runs'] as const;

/** 执行记录列表：存在活跃 Run 时加快轮询，页面隐藏时不后台刷新 */
export function useRunsQuery() {
  return useQuery({
    queryKey: runsQueryKey,
    queryFn: executionsApi.listRuns,
    refetchInterval: (query) => {
      const hasActive = (query.state.data?.runs ?? []).some(
        (r) => r.status === 'pending' || r.status === 'running' || r.status === 'waiting_human',
      );
      return hasActive ? 3_000 : 15_000;
    },
    refetchIntervalInBackground: false,
  });
}

/** 人工任务确认后需同时失效当前运行快照与全局人工任务列表缓存 */
export function useResolveHumanTask(runId: string | undefined) {
  const queryClient = useQueryClient();
  return useCallback(
    async (taskId: string, response: Record<string, unknown>) => {
      await executionsApi.resolveHumanTask(taskId, response);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(runId) }),
        queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
      ]);
    },
    [queryClient, runId],
  );
}
