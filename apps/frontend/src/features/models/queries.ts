import { useQuery, useQueryClient } from '@tanstack/react-query';
import { modelsApi } from './api';

/** 查询键保持与原页面一致：['models'] 前缀失效会同时刷新供应商与模型列表 */
export const modelsQueryKeys = {
  all: ['models'] as const,
  providers: ['models', 'providers'] as const,
  list: ['models', 'all'] as const,
};

export function useModelProvidersQuery() {
  return useQuery({
    queryKey: modelsQueryKeys.providers,
    queryFn: modelsApi.listProviders,
  });
}

export function useAllModelsQuery() {
  return useQuery({
    queryKey: modelsQueryKeys.list,
    queryFn: () => modelsApi.listModels(true),
  });
}

/** 模型与供应商缓存失效统一入口，避免在组件中重复硬编码 queryKey */
export function useInvalidateModels() {
  const queryClient = useQueryClient();
  return {
    invalidateModels: () => queryClient.invalidateQueries({ queryKey: modelsQueryKeys.all }),
    invalidateProviders: () =>
      queryClient.invalidateQueries({ queryKey: modelsQueryKeys.providers }),
    invalidateAll: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: modelsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['system-status'] }),
      ]);
    },
  };
}
