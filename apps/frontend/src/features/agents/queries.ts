import { useQuery } from '@tanstack/react-query';
import { agentsApi } from './api';

export const agentsQueryKey = ['agents'] as const;

export function useAgentsQuery() {
  return useQuery({
    queryKey: agentsQueryKey,
    queryFn: agentsApi.list,
  });
}
