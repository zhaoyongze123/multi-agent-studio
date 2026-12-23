import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Inbox,
  RefreshCw,
  Workflow,
} from 'lucide-react';
import { Main } from '@/applications/admin/upstream/components/layout/main';
import { ErrorState } from '@/components/composite/ErrorState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AnalyticsTrendChart,
  ExecutionTrendChart,
  SimpleBarList,
} from './DashboardCharts';
import {
  DashboardLoading,
  DashboardPendingTasksCard,
  DashboardPublishedWorkflowsCard,
  DashboardRecentRunsCard,
  dashboardDate,
} from './DashboardOverview';
import { useDashboardQuery } from './queries';

const STATUS_LABELS: Record<string, string> = {
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  running: '运行中',
  pending: '等待执行',
  waiting_human: '待人工',
};

function formatDuration(seconds: number | null): string {
  if (seconds === null) return '—';
  return `${seconds.toFixed(1)}s`;
}

/**
 * 管理工作台 Dashboard（复用 shadcn-admin 官方 Dashboard 页面布局）：
 * Overview 展示 4 项核心指标 + 执行趋势柱状图 + 最近执行；
 * Analytics 展示趋势面积图、状态/流程分布与实时运行态势。
 * 所有指标均来自真实 /api/dashboard 聚合接口，禁止随机演示数据。
 */
export function DashboardPage() {
  const query = useDashboardQuery();
  const data = query.data;

  return (
    <div className="flex-1 overflow-auto pb-safe">
      <Main className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
            <Badge variant="outline" data-testid="dashboard-range">
              最近 {data?.metrics.rangeDays ?? 30} 天
            </Badge>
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
          <Tabs orientation="vertical" defaultValue="overview" className="space-y-4">
            <div className="w-full overflow-x-auto pb-2">
              <TabsList>
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="analytics">Analytics</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">总执行次数</CardTitle>
                    <Activity className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-metric-total"
                      className="text-2xl font-bold font-mono tabular-nums"
                    >
                      {data.metrics.totalExecutions}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      最近 {data.metrics.rangeDays} 天正式业务执行
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">执行成功率</CardTitle>
                    <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-metric-success-rate"
                      className="text-2xl font-bold font-mono tabular-nums"
                    >
                      {data.metrics.successRate === null ? '—' : `${data.metrics.successRate}%`}
                    </div>
                    <p className="text-xs text-muted-foreground">已完成 / 已终态执行</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">可用 Agent</CardTitle>
                    <Bot className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-metric-agents"
                      className="text-2xl font-bold font-mono tabular-nums"
                    >
                      {data.metrics.availableAgents}
                    </div>
                    <p className="text-xs text-muted-foreground">当前已发布的 Native Agent 资源</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">平均执行耗时</CardTitle>
                    <Clock className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div
                      data-testid="dashboard-metric-avg-duration"
                      className="text-2xl font-bold font-mono tabular-nums"
                    >
                      {formatDuration(data.metrics.avgDurationSeconds)}
                    </div>
                    <p className="text-xs text-muted-foreground">已完成执行的平均耗时</p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
                <Card className="col-span-1 lg:col-span-4">
                  <CardHeader>
                    <CardTitle>执行趋势</CardTitle>
                    <CardDescription>最近 {data.metrics.rangeDays} 天 Agent 与工作流执行次数</CardDescription>
                  </CardHeader>
                  <CardContent className="px-2 sm:px-6" data-testid="dashboard-trend-chart">
                    <ExecutionTrendChart data={data.trend} />
                  </CardContent>
                </Card>
                <div className="col-span-1 lg:col-span-3">
                  <DashboardRecentRunsCard data={data} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
                <div className="col-span-1 lg:col-span-4">
                  <DashboardPublishedWorkflowsCard data={data} />
                </div>
                <div className="col-span-1 lg:col-span-3">
                  <DashboardPendingTasksCard data={data} />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="analytics" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>执行与成功趋势</CardTitle>
                  <CardDescription>最近 {data.metrics.rangeDays} 天执行总数与成功完成对比</CardDescription>
                </CardHeader>
                <CardContent className="px-2 sm:px-6">
                  <AnalyticsTrendChart data={data.trend} />
                </CardContent>
              </Card>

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
                    <p className="text-xs text-muted-foreground">可交付使用的流程模板</p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
                <Card className="col-span-1 lg:col-span-4">
                  <CardHeader>
                    <CardTitle>执行状态分布</CardTitle>
                    <CardDescription>最近 {data.metrics.rangeDays} 天各终态与进行中状态占比</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <SimpleBarList
                      items={data.statusBreakdown.map((item) => ({
                        name: STATUS_LABELS[item.status] ?? item.status,
                        value: item.count,
                      }))}
                      barClass="bg-[var(--primary)]"
                      valueFormatter={(n) => `${n}`}
                    />
                  </CardContent>
                </Card>
                <Card className="col-span-1 lg:col-span-3">
                  <CardHeader>
                    <CardTitle>热门流程</CardTitle>
                    <CardDescription>最近 {data.metrics.rangeDays} 天执行次数 Top 5</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <SimpleBarList
                      items={data.workflowBreakdown.map((item) => ({
                        name: item.name,
                        value: item.count,
                      }))}
                      barClass="bg-[var(--muted-foreground)]"
                      valueFormatter={(n) => `${n}`}
                    />
                  </CardContent>
                </Card>
              </div>

              <DashboardRecentRunsCard data={data} />
            </TabsContent>
          </Tabs>
        )}
      </Main>
    </div>
  );
}
