import { Activity, AlertTriangle, Inbox, Play, RefreshCw, Workflow } from 'lucide-react';
import { Main } from '@/applications/admin/upstream/components/layout/main';
import { ErrorState } from '@/components/composite/ErrorState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminLink as Link } from '@/lib/admin-router';
import {
  DashboardLoading,
  DashboardPendingTasksCard,
  DashboardPublishedWorkflowsCard,
  DashboardRecentRunsCard,
  dashboardDate,
} from './DashboardOverview';
import { useDashboardQuery } from './queries';

/**
 * 概览首页（上游 shadcn-admin Main + 4 列 KPI Card + 7 栏主次布局）：
 * 全部指标与列表来自真实后端 useDashboardQuery()，完整保留待办排序、快捷发起与错误恢复契约。
 */
export function DashboardPage() {
  const query = useDashboardQuery();
  const data = query.data;

  return (
    <div className="flex-1 overflow-auto pb-safe">
      <Main className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl font-bold tracking-tight">概览首页</h1>
            <div
              className="flex items-center gap-2 text-xs text-muted-foreground"
              data-testid="dashboard-freshness"
            >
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
          <div className="flex items-center space-x-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`}
              />
              刷新
            </Button>
            {data?.counts.publishedWorkflows === 0 ? (
              <Button asChild size="sm">
                <Link to="/workflows">前往流程中心</Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link to="/workspace">
                  <Play aria-hidden="true" className="h-4 w-4" />
                  发起任务
                </Link>
              </Button>
            )}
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

        {data && (
          <Tabs defaultValue="overview" className="space-y-4">
            <div className="w-full overflow-x-auto pb-1">
              <TabsList>
                <TabsTrigger value="overview">运行概览</TabsTrigger>
                <TabsTrigger value="runs">最近执行</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">待人工处理</CardTitle>
                    <Inbox className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-count-pending"
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        data.counts.pendingTasks > 0 ? 'text-[var(--warning)]' : ''
                      }`}
                    >
                      {data.counts.pendingTasks}
                    </div>
                    <p className="text-xs text-muted-foreground">尚未处理的人工任务</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">未结束执行</CardTitle>
                    <Activity className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-count-active"
                      className="text-2xl font-bold font-mono tabular-nums"
                    >
                      {data.counts.activeRuns}
                    </div>
                    <p className="text-xs text-muted-foreground">等待执行、执行中及待人工</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">近24小时失败</CardTitle>
                    <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-count-failed"
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        data.counts.failedStartedLast24h > 0 ? 'text-[var(--destructive)]' : ''
                      }`}
                    >
                      {data.counts.failedStartedLast24h}
                    </div>
                    <p className="text-xs text-muted-foreground">近24小时发起且当前为失败的执行</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">已发布业务流程</CardTitle>
                    <Workflow className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-count-published"
                      className="text-2xl font-bold font-mono tabular-nums"
                    >
                      {data.counts.publishedWorkflows}
                    </div>
                    <p className="text-xs text-muted-foreground">可立即发起执行的模板</p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
                <div className="col-span-1 lg:col-span-4">
                  <DashboardPublishedWorkflowsCard data={data} />
                </div>
                <div className="col-span-1 lg:col-span-3">
                  <DashboardPendingTasksCard data={data} />
                </div>
              </div>

              <DashboardRecentRunsCard data={data} />
            </TabsContent>

            <TabsContent value="runs" className="space-y-4">
              <DashboardRecentRunsCard data={data} />
            </TabsContent>
          </Tabs>
        )}
      </Main>
    </div>
  );
}
