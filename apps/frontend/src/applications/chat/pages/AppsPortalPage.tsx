import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { AnimatedGroup } from '@/components/ui/upstream/motion-primitives/animated-group';
import { GlowEffect } from '@/components/ui/upstream/motion-primitives/glow-effect';
import { InView } from '@/components/ui/upstream/motion-primitives/in-view';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogDescription,
  MorphingDialogSubtitle,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from '@/components/ui/upstream/motion-primitives/morphing-dialog';
import { Spotlight } from '@/components/ui/upstream/motion-primitives/spotlight';
import { Tilt } from '@/components/ui/upstream/motion-primitives/tilt';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { studioApi } from '@/lib/api';
import { MOTION_STAGGER } from '@/lib/motion';
import { prefetchPortalRoutePath } from '@/applications/chat/route-loaders';

export function AppsPortalPage() {
  const queryClient = useQueryClient();
  const appsQuery = useQuery({
    queryKey: ['applications', 'published'],
    queryFn: () => studioApi.listApplications('published'),
    staleTime: 60_000,
  });

  const apps = appsQuery.data?.applications ?? [];

  const prefetchAppChat = (appId: string) => {
    prefetchPortalRoutePath(`/apps/${appId}/chat`);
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
          <EmptyState title="暂无已发布应用" description="请先在管理端发布流程并创建应用。" />
        ) : (
          <InView
            variants={{
              hidden: { opacity: 0, y: 12 },
              visible: { opacity: 1, y: 0 },
            }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            viewOptions={{ once: true, amount: 0.1 }}
          >
            <AnimatedGroup
              preset="blur-slide"
              variants={{
                container: {
                  visible: { transition: { staggerChildren: MOTION_STAGGER.normal } },
                },
              }}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              {apps.map((app) => {
                const ver = app.publishedAppVersion ?? app.currentVersion ?? 1;
                return (
                  <Tilt key={app.id} rotationFactor={8} isRevese className="h-full">
                    <Card
                      data-testid={`portal-app-${app.id}`}
                      onMouseEnter={() => prefetchAppChat(app.id)}
                      onFocus={() => prefetchAppChat(app.id)}
                      className="group interactive-surface relative flex h-full flex-col overflow-hidden hover:border-[var(--primary)]/45 hover:shadow-sm"
                    >
                      <Spotlight
                        className="from-[var(--primary)]/15 via-[var(--primary)]/5 to-transparent blur-2xl"
                        size={220}
                      />
                      <CardHeader className="relative z-10 pb-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="relative shrink-0">
                              <GlowEffect
                                colors={['var(--primary)', 'var(--accent)', 'var(--primary)']}
                                mode="breathe"
                                blur="soft"
                                duration={4}
                                scale={1.08}
                                className="opacity-0 transition-opacity duration-300 group-hover:opacity-65"
                              />
                              <ResourceAvatar
                                avatar={app.avatar}
                                name={app.name}
                                fallbackIcon="layers"
                                size="lg"
                                className="relative"
                                data-testid={`portal-app-avatar-${app.id}`}
                              />
                            </div>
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
                      <CardContent className="relative z-10 flex flex-1 flex-col justify-between gap-3 text-xs leading-relaxed text-[var(--muted-foreground)]">
                        <p className="line-clamp-3">
                          {app.summary || app.description || '点击进入多轮协作对话工作台。'}
                        </p>
                        {app.tags && app.tags.length > 0 && (
                          <div className="truncate text-[11px] text-[var(--muted-foreground)]/80">
                            {app.tags.slice(0, 4).join(' · ')}
                          </div>
                        )}
                      </CardContent>
                      <div className="relative z-10 flex items-center gap-2 px-6 pb-5 pt-2">
                        <MorphingDialog
                          transition={{ type: 'spring', bounce: 0.05, duration: 0.25 }}
                        >
                          <MorphingDialogTrigger
                            style={{ borderRadius: '8px' }}
                            className="inline-flex h-8 shrink-0 items-center justify-center border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--accent)]"
                          >
                            详情
                          </MorphingDialogTrigger>
                          <MorphingDialogContainer>
                            <MorphingDialogContent
                              style={{ borderRadius: '18px' }}
                              className="pointer-events-auto relative flex w-full max-w-md flex-col overflow-hidden border border-[var(--border)] bg-[var(--card)] p-6 shadow-xl"
                            >
                              <div className="flex items-center gap-3 pr-8">
                                <ResourceAvatar
                                  avatar={app.avatar}
                                  name={app.name}
                                  fallbackIcon="layers"
                                  size="lg"
                                />
                                <div className="min-w-0">
                                  <MorphingDialogTitle className="truncate text-lg font-semibold text-[var(--foreground)]">
                                    {app.name}
                                  </MorphingDialogTitle>
                                  <MorphingDialogSubtitle className="text-xs text-[var(--muted-foreground)]">
                                    {app.category || '智能体应用'} · v{ver}
                                  </MorphingDialogSubtitle>
                                </div>
                              </div>
                              <MorphingDialogDescription
                                disableLayoutAnimation
                                variants={{
                                  initial: { opacity: 0, y: 12 },
                                  animate: { opacity: 1, y: 0 },
                                  exit: { opacity: 0, y: 12 },
                                }}
                                className="mt-4 space-y-3 text-sm leading-relaxed text-[var(--muted-foreground)]"
                              >
                                <p>
                                  {app.description || app.summary || '点击进入多轮协作对话工作台。'}
                                </p>
                                {app.tags && app.tags.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {app.tags.map((tag) => (
                                      <span
                                        key={tag}
                                        className="rounded-md bg-[var(--muted)] px-2 py-0.5 text-[11px] text-[var(--foreground)]"
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                <div className="pt-2">
                                  <Button asChild size="sm" className="w-full gap-1.5">
                                    <Link to={`/apps/${app.id}/chat`}>
                                      进入对话
                                      <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                  </Button>
                                </div>
                              </MorphingDialogDescription>
                              <MorphingDialogClose className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]" />
                            </MorphingDialogContent>
                          </MorphingDialogContainer>
                        </MorphingDialog>

                        <Button asChild size="sm" className="flex-1 gap-1.5">
                          <Link to={`/apps/${app.id}/chat`}>
                            进入对话
                            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
                          </Link>
                        </Button>
                      </div>
                    </Card>
                  </Tilt>
                );
              })}
            </AnimatedGroup>
          </InView>
        )}
      </ContentLayout>
    </div>
  );
}
