import { Play, RefreshCw } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import { ErrorState } from '@/components/composite/ErrorState';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Button } from '@/components/ui/button';
import { DashboardLoading, DashboardOverview, dashboardDate } from './DashboardOverview';
import { useDashboardQuery } from './queries';

/**
 * 概览首页入口：仅负责查询状态编排与页面骨架，
 * 指标、待办、已发布流程与最近执行明细由 DashboardOverview 承担。
 */
export function DashboardPage() {
  const query = useDashboardQuery();
  const data = query.data;

  return (
    <ContentLayout
      title="概览首页"
      actions={
        <>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw
              aria-hidden="true"
              className={`h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`}
            />{' '}
            刷新
          </Button>
          {data?.counts.publishedWorkflows === 0 ? (
            <Button asChild>
              <Link to="/workflows">前往流程中心</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link to="/workspace">
                <Play aria-hidden="true" className="h-4 w-4" />
                发起任务
              </Link>
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <span>当前工作空间 · 本地时间</span>
        <div className="flex items-center gap-2" data-testid="dashboard-freshness">
          {data && <time dateTime={data.asOf}>更新于 {dashboardDate(data.asOf)}</time>}
          <span role="status">
            {query.isFetching
              ? '正在更新'
              : query.isError
                ? '更新失败'
                : data
                  ? '每15秒自动更新'
                  : ''}
          </span>
        </div>
      </div>
      {query.isError && (
        <ErrorState
          title={data ? '首页更新失败，以下为上次成功获取的数据' : '无法加载首页'}
          error={
            data ? '请检查连接后刷新，旧数据可能已过时。' : '暂时无法获取任务概况，请稍后重试。'
          }
          onRetry={() => void query.refetch()}
        />
      )}
      {!data && query.isPending && <DashboardLoading />}
      {data && <DashboardOverview data={data} />}
    </ContentLayout>
  );
}
