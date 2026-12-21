import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { AnimatedGroup } from '@/components/motion-primitives/animated-group';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { studioApi } from '@/lib/api';
import { MOTION_STAGGER } from '@/lib/motion';
import { prefetchRoutePath } from '@/lib/route-loaders';

export function AppsPortalPage() {
  const queryClient = useQueryClient();
  const appsQuery = useQuery({
    queryKey: ['applications', 'published'],
    queryFn: () => studioApi.listApplications('published'),
    staleTime: 60_000,
  });

  const apps = appsQuery.data?.applications ?? [];

  const prefetchAppChat = (appId: string) => {
    prefetchRoutePath(`/apps/${appId}/chat`);
    void queryClient.prefetchQuery({
      queryKey: ['conversations', appId],
      queryFn: () => studioApi.listConversations(appId),
      staleTime: 20_000,
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--border)] px-4">
        <SidebarTrigger />
      </div>
      <ContentLayout title="应用广场">
        {appsQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-44 w-full rounded-lg" />
            <Skeleton className="h-44 w-full rounded-lg" />
            <Skeleton className="h-44 w-full rounded-lg" />
          </div>
        ) : appsQuery.isError ? (
          <ErrorState
            title="应用列表加载失败"
            error={appsQuery.error}
            onRetry={() => void appsQuery.refetch()}
          />
        ) : apps.length === 0 ? (
          <EmptyState
            title="暂无已发布应用"
            description="请先在管理端发布流程并创建应用。"
          />
        ) : (
          <AnimatedGroup
            preset="blur-slide"
            staggerChildren={MOTION_STAGGER.normal}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            {apps.map((app) => {
              const ver = app.publishedAppVersion ?? app.currentVersion ?? 1;
              return (
                <Card
                  key={app.id}
                  data-testid={`portal-app-${app.id}`}
                  onMouseEnter={() => prefetchAppChat(app.id)}
                  onFocus={() => prefetchAppChat(app.id)}
                  className="group interactive-surface flex h-full flex-col hover:border-[var(--primary)]/45 hover:shadow-sm"
                >
                  <CardHeader className="pb-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <ResourceAvatar
                          avatar={app.avatar}
                          name={app.name}
                          fallbackIcon="layers"
                          size="lg"
                          data-testid={`portal-app-avatar-${app.id}`}
                        />
                        <div className="min-w-0">
                          <CardTitle className="truncate text-base leading-snug">
                            {app.name}
                          </CardTitle>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                            {app.category && <span className="truncate">{app.category}</span>}
                            {app.category && <span>·</span>}
                            <span className="font-mono tabular-nums">v{ver}</span>
                          </div>
                        </div>
                      </div>
                      <StatusBadge status={app.status} className="shrink-0" />
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-3 text-xs leading-relaxed text-[var(--muted-foreground)]">
                    <p className="line-clamp-3">
                      {app.summary || app.description || '点击进入多轮协作对话工作台。'}
                    </p>
                    {app.tags && app.tags.length > 0 && (
                      <div className="truncate text-[11px] text-[var(--muted-foreground)]/80">
                        {app.tags.slice(0, 4).join(' · ')}
                      </div>
                    )}
                  </CardContent>
                  <div className="px-6 pb-5 pt-2">
                    <Button asChild size="sm" className="w-full gap-1.5">
                      <Link to={`/apps/${app.id}/chat`}>
                        进入对话
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
                      </Link>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </AnimatedGroup>
        )}
      </ContentLayout>
    </div>
  );
}
