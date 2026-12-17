import { useQuery } from '@tanstack/react-query';
import { studioApi } from '@/lib/api';

export function useCurrentUser() {
  const query = useQuery({
    queryKey: ['me'],
    queryFn: studioApi.getMe,
    staleTime: 30_000,
  });

  return {
    ...query,
    user: query.data?.user ?? null,
    canAccessStudio: query.data?.canAccessStudio ?? false,
    canManageUsers: query.data?.canManageUsers ?? false,
  };
}
