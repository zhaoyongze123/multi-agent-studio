import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SaveSandboxSkillPayload } from '../api';
import { sandboxSkillsApi } from './api';

export const sandboxSkillsQueryKey = ['sandbox', 'skills'] as const;

export function useSandboxSkillsQuery() {
  return useQuery({
    queryKey: sandboxSkillsQueryKey,
    queryFn: sandboxSkillsApi.list,
  });
}

function useInvalidateSandboxSkills() {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: sandboxSkillsQueryKey });
  };
}

export function useCreateSandboxSkillMutation() {
  const invalidate = useInvalidateSandboxSkills();
  return useMutation({
    mutationFn: (payload: SaveSandboxSkillPayload) => sandboxSkillsApi.create(payload),
    onSuccess: invalidate,
  });
}

export function useUpdateSandboxSkillMutation() {
  const invalidate = useInvalidateSandboxSkills();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SaveSandboxSkillPayload }) =>
      sandboxSkillsApi.update(id, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteSandboxSkillMutation() {
  const invalidate = useInvalidateSandboxSkills();
  return useMutation({
    mutationFn: (id: string) => sandboxSkillsApi.remove(id),
    onSuccess: invalidate,
  });
}
