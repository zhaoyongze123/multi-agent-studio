import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from './api';

export const dashboardQueryKey = ['dashboard'] as const;

/** 概览首页快照：15 秒轮询，页面隐藏时不后台刷新，失败不自动重试 */
export function useDashboardQuery() {
  return useQuery({
    queryKey: dashboardQueryKey,
    queryFn: dashboardApi.getDashboard,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
    retry: false,
  });
}
