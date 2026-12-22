import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { playgroundApi } from './api';

// queryKey 与原实现保持一致，避免影响其他页面依赖的缓存与失效链路
export const playgroundAgentsQueryKey = ['sandbox', 'agents'] as const;
export const playgroundModelsQueryKey = ['sandbox', 'models'] as const;
export const playgroundSkillsQueryKey = ['sandbox', 'skills'] as const;

export function usePlaygroundAgentsQuery() {
  return useQuery({
    queryKey: playgroundAgentsQueryKey,
    queryFn: playgroundApi.listAgents,
  });
}

export function usePlaygroundModelsQuery() {
  return useQuery({
    queryKey: playgroundModelsQueryKey,
    queryFn: playgroundApi.listModels,
  });
}

export function usePlaygroundSkillsQuery() {
  return useQuery({
    queryKey: playgroundSkillsQueryKey,
    queryFn: playgroundApi.listSkills,
  });
}

/** 发送消息后刷新 Agent 列表，保持与原页面一致的缓存失效范围 */
export function useInvalidatePlaygroundAgents() {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: playgroundAgentsQueryKey }),
    [queryClient],
  );
}
