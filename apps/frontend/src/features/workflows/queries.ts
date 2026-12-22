import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { workflowsApi } from './api';

// 写操作统一按前缀 ['workflows'] 失效，与历史 queryKey 保持一致
export const workflowsQueryKey = ['workflows'] as const;
export const workflowsSummaryQueryKey = ['workflows', 'summary'] as const;
export const workflowDetailQueryKey = (id: string | null) => ['workflow', id] as const;

export function useWorkflowsSummaryQuery() {
  return useQuery({
    queryKey: workflowsSummaryQueryKey,
    queryFn: workflowsApi.listSummary,
  });
}

/** 版本抽屉数据：仅在选中流程后请求详情 */
export function useWorkflowDetailQuery(workflowId: string | null) {
  return useQuery({
    queryKey: workflowDetailQueryKey(workflowId),
    queryFn: () => workflowsApi.getDetail(workflowId!),
    enabled: Boolean(workflowId),
  });
}

export function useInvalidateWorkflows() {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: workflowsQueryKey }),
    [queryClient],
  );
}
