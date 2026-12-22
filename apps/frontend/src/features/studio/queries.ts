import { useQuery, useQueryClient } from '@tanstack/react-query';
import { studioFeatureApi } from './api';

export function useWorkflowQuery(workflowId: string | undefined) {
  return useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => studioFeatureApi.getWorkflow(workflowId!),
    enabled: Boolean(workflowId),
  });
}

export function useStudioAgentsQuery() {
  return useQuery({ queryKey: ['agents'], queryFn: studioFeatureApi.listAgents });
}

export function useWorkflowSummariesQuery() {
  return useQuery({
    queryKey: ['workflows', 'summary'],
    queryFn: studioFeatureApi.listWorkflowSummaries,
  });
}

/** 保存/发布后按 ['workflows'] 前缀失效，同时覆盖 summary 与完整列表缓存 */
export function useInvalidateWorkflows() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['workflows'] });
}
