import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { studioApi } from '@/lib/api';
import type { SaveSandboxAgentPayload } from '../api';
import { sandboxAgentsApi } from './api';

// queryKey 与原实现保持一致，避免影响其他页面依赖的缓存与失效链路
export const sandboxAgentsQueryKey = ['sandbox', 'agents'] as const;
// 模型配置统一复用统一注册表查询键（与模型管理页共享缓存）
export const sandboxModelsQueryKey = ['models', 'all'] as const;
export const sandboxSkillsQueryKey = ['sandbox', 'skills'] as const;
export const sandboxConnectorsQueryKey = ['sandbox', 'connectors'] as const;

export type AgentLifecycleAction = 'disable' | 'archive' | 'restore';

export function useSandboxAgentsQuery() {
  return useQuery({
    queryKey: sandboxAgentsQueryKey,
    queryFn: sandboxAgentsApi.listAgents,
  });
}

export function useSandboxModelsQuery() {
  return useQuery({
    queryKey: sandboxModelsQueryKey,
    queryFn: () => studioApi.listModels(true),
  });
}

export function useSandboxSkillsQuery() {
  return useQuery({
    queryKey: sandboxSkillsQueryKey,
    queryFn: sandboxAgentsApi.listSkills,
  });
}

export function useSandboxConnectorsQuery() {
  return useQuery({
    queryKey: sandboxConnectorsQueryKey,
    queryFn: sandboxAgentsApi.listConnectors,
  });
}

/**
 * Agent 配置变更后需要同时失效：Agent 列表、Studio 侧 Agent 目录与系统状态摘要，
 * 与原实现保持同一组缓存失效键。
 */
export function useInvalidateSandboxAgents() {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: sandboxAgentsQueryKey }),
        queryClient.invalidateQueries({ queryKey: ['agents'] }),
        queryClient.invalidateQueries({ queryKey: ['system-status'] }),
      ]),
    [queryClient],
  );
}

export function useCreateSandboxAgentMutation() {
  return useMutation({
    mutationFn: (payload: SaveSandboxAgentPayload) => sandboxAgentsApi.createAgent(payload),
  });
}

export function useUpdateSandboxAgentMutation() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<SaveSandboxAgentPayload> }) =>
      sandboxAgentsApi.updateAgent(id, payload),
  });
}

export function usePublishSandboxAgentMutation() {
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) =>
      sandboxAgentsApi.publishAgent(id, note),
  });
}

export function useAgentLifecycleMutation() {
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: AgentLifecycleAction }) =>
      action === 'disable'
        ? sandboxAgentsApi.disableAgent(id)
        : action === 'archive'
          ? sandboxAgentsApi.archiveAgent(id)
          : sandboxAgentsApi.restoreAgent(id),
  });
}

export function useDeleteSandboxAgentMutation() {
  return useMutation({
    mutationFn: (id: string) => sandboxAgentsApi.deleteAgent(id),
  });
}
