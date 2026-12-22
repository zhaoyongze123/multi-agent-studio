import { useQuery, useQueryClient } from '@tanstack/react-query';
import { runSnapshotQueryKey } from '@/hooks/useRunStream';
import { workspaceApi } from './api';

export function useWorkspaceWorkflowsQuery() {
  return useQuery({
    queryKey: ['workflows'],
    queryFn: workspaceApi.listWorkflows,
  });
}

/** 工作台缓存失效：启动执行刷新运行列表；人工任务处理后并行刷新运行快照与待办列表 */
export function useWorkspaceCacheInvalidation() {
  const queryClient = useQueryClient();
  return {
    invalidateRuns: () => queryClient.invalidateQueries({ queryKey: ['runs'] }),
    invalidateAfterHumanTask: (runId: string | null) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(runId) }),
        queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
      ]),
  };
}
