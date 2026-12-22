import { useQuery } from '@tanstack/react-query';
import { settingsApi } from './api';

export const systemStatusQueryKey = ['system-status'] as const;

/** 平台连通性状态：30 秒轮询，页面隐藏时不后台刷新 */
export function useSystemStatusQuery() {
  return useQuery({
    queryKey: systemStatusQueryKey,
    queryFn: settingsApi.getSystemStatus,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}
