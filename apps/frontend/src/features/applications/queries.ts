import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { applicationsApi } from './api';
import {
  toCreateApplicationRequest,
  toUpdateApplicationRequest,
  type ApplicationPayload,
} from './adapters';

export const applicationsQueryKey = ['applications'] as const;
export const workflowsSummaryQueryKey = ['workflows', 'summary'] as const;
export const agentsQueryKey = ['agents'] as const;

export function useApplicationsQuery() {
  return useQuery({
    queryKey: applicationsQueryKey,
    queryFn: applicationsApi.list,
  });
}

export function useWorkflowsSummaryQuery() {
  return useQuery({
    queryKey: workflowsSummaryQueryKey,
    queryFn: applicationsApi.listWorkflowsSummary,
  });
}

export function useAgentsQuery() {
  return useQuery({
    queryKey: agentsQueryKey,
    queryFn: applicationsApi.listAgents,
  });
}

/** 应用写操作统一失效应用列表缓存（工作流/Agent 目录由各自查询维护） */
function useInvalidateApplications() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: applicationsQueryKey });
}

export function useCreateApplicationMutation() {
  const invalidate = useInvalidateApplications();
  return useMutation({
    mutationFn: (payload: ApplicationPayload) =>
      applicationsApi.create(toCreateApplicationRequest(payload)),
    onSuccess: invalidate,
  });
}

export function useUpdateApplicationMutation() {
  const invalidate = useInvalidateApplications();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ApplicationPayload }) =>
      applicationsApi.update(id, toUpdateApplicationRequest(payload)),
    onSuccess: invalidate,
  });
}

export function usePublishApplicationMutation() {
  const invalidate = useInvalidateApplications();
  return useMutation({
    // 先保存当前未落盘草稿修改，再发布新版本，最后统一失效列表缓存
    mutationFn: async ({
      id,
      payload,
      note,
    }: {
      id: string;
      payload: ApplicationPayload;
      note?: string;
    }) => {
      await applicationsApi.update(id, toUpdateApplicationRequest(payload));
      return applicationsApi.publish(id, note);
    },
    onSuccess: invalidate,
  });
}

export type ApplicationLifecycleAction = 'disable' | 'archive' | 'restore';

export function useApplicationLifecycleMutation() {
  const invalidate = useInvalidateApplications();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: ApplicationLifecycleAction }) =>
      action === 'disable'
        ? applicationsApi.disable(id)
        : action === 'archive'
          ? applicationsApi.archive(id)
          : applicationsApi.restore(id),
    onSuccess: invalidate,
  });
}

export function useDeleteApplicationMutation() {
  const invalidate = useInvalidateApplications();
  return useMutation({
    mutationFn: (id: string) => applicationsApi.remove(id),
    onSuccess: invalidate,
  });
}

export function usePreviewExternalActionsMutation() {
  return useMutation({
    mutationFn: (appId: string) => applicationsApi.previewExternalActions(appId),
  });
}

export function usePublishExternalActionsMutation() {
  return useMutation({
    mutationFn: (appId: string) => applicationsApi.publishExternalActions(appId),
  });
}
