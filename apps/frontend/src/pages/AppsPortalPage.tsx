import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bot } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { studioApi } from '@/lib/api';

export function AppsPortalPage() {
  const appsQuery = useQuery({
    queryKey: ['applications', 'published'],
    queryFn: () => studioApi.listApplications('published'),
  });

  const apps = appsQuery.data?.applications ?? [];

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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((app) => (
            <Card key={app.id} data-testid={`portal-app-${app.id}`} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <CardTitle className="text-base">{app.name}</CardTitle>
                  </div>
                  <StatusBadge status={app.status} />
                </div>
              </CardHeader>
              <CardContent className="flex-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                {app.description || '点击进入多轮协作对话工作台。'}
              </CardContent>
              <div className="px-6 pb-5 pt-2">
                <Button asChild size="sm" className="w-full gap-1.5">
                  <Link to={`/apps/${app.id}/chat`}>
                    进入对话
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      </ContentLayout>
    </div>
  );
}
