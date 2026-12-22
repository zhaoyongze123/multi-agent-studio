import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SaveSandboxModelPayload } from '../api';
import { sandboxModelsApi } from './api';

export const sandboxModelsQueryKey = ['sandbox', 'models'] as const;

export function useSandboxModelsQuery() {
  return useQuery({
    queryKey: sandboxModelsQueryKey,
    queryFn: sandboxModelsApi.list,
  });
}

function useInvalidateSandboxModels() {
  const queryClient = useQueryClient();
  return async (options?: { agents?: boolean }) => {
    await queryClient.invalidateQueries({ queryKey: sandboxModelsQueryKey });
    // 模型配置变更会影响 Agent 列表展示，保存后需同步刷新 agents 缓存
    if (options?.agents) {
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    }
  };
}

export function useCreateSandboxModelMutation() {
  const invalidate = useInvalidateSandboxModels();
  return useMutation({
    mutationFn: (payload: SaveSandboxModelPayload) => sandboxModelsApi.create(payload),
    onSuccess: () => invalidate({ agents: true }),
  });
}

export function useUpdateSandboxModelMutation() {
  const invalidate = useInvalidateSandboxModels();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SaveSandboxModelPayload }) =>
      sandboxModelsApi.update(id, payload),
    onSuccess: () => invalidate({ agents: true }),
  });
}

export function useDeleteSandboxModelMutation() {
  const invalidate = useInvalidateSandboxModels();
  return useMutation({
    mutationFn: (id: string) => sandboxModelsApi.remove(id),
    onSuccess: () => invalidate(),
  });
}
