import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import type { ApplicationDto } from '@studio/contracts';
import { ErrorState } from '@/components/composite/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { ConversationWorkspace } from '@/features/conversation/ConversationWorkspace';
import { studioApi } from '@/lib/api';

export function AppChatPage() {
  const { appId, conversationId } = useParams<{
    appId: string;
    conversationId?: string;
  }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const cachedApp = (() => {
    if (!appId) return undefined;
    const published = queryClient.getQueryData<{ applications: ApplicationDto[] }>([
      'applications',
      'published',
    ]);
    const fromPublished = published?.applications.find((a) => a.id === appId);
    if (fromPublished) return fromPublished;
    const all = queryClient.getQueryData<{ applications: ApplicationDto[] }>(['applications']);
    return all?.applications.find((a) => a.id === appId);
  })();
  const cachedUpdatedAt =
    queryClient.getQueryState(['applications', 'published'])?.dataUpdatedAt ||
    queryClient.getQueryState(['applications'])?.dataUpdatedAt;

  const appQuery = useQuery({
    queryKey: ['application', appId],
    queryFn: () => studioApi.getApplication(appId!),
    enabled: Boolean(appId),
    initialData: cachedApp,
    initialDataUpdatedAt: cachedApp ? cachedUpdatedAt : undefined,
    staleTime: 60_000,
  });

  if (appQuery.isLoading) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="min-h-0 flex-1 w-full" />
      </div>
    );
  }

  if (appQuery.isError || !appQuery.data) {
    return (
      <div className="p-6">
        <ErrorState
          title="应用加载失败"
          error={appQuery.error ?? '未找到对应应用'}
          onRetry={() => void appQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <ConversationWorkspace
      application={appQuery.data}
      initialConversationId={conversationId}
      onConversationChange={(nextId) => {
        if (appId) {
          navigate(`/apps/${appId}/chat/${nextId}`, { replace: true });
        }
      }}
    />
  );
}
