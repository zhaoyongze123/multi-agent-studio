import type { ReactNode } from 'react';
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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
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

function MetricCard({
  title,
  value,
  description,
  icon,
  valueTestId,
  valueClassName,
}: {
  title: string;
  value: ReactNode;
  description: string;
  icon: ReactNode;
  valueTestId: string;
  valueClassName?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <CardAction className="text-muted-foreground [&_svg]:size-4">{icon}</CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div data-testid={valueTestId} className={valueClassName}>
          {value}
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

/**
 * 管理工作台 Dashboard（官方 shadcn-admin Dashboard 布局 + 官方 shadcn Chart/Card/Tabs 组件）：
 * Overview 展示 4 项核心指标 + 执行趋势柱状图 + 最近执行；
 * Analytics 展示趋势面积图、状态/流程分布与实时运行态势。
 * 所有指标均来自真实 /api/dashboard 聚合接口，禁止随机演示数据。
 */
export function DashboardPage() {
  const query = useDashboardQuery();
  const data = query.data;

  return (
    <div className="flex-1 overflow-auto pb-safe">
      <Main className="flex flex-col gap-4">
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {query.isFetching ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCw data-icon="inline-start" />
            )}
            刷新
          </Button>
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
          <Tabs
            orientation="vertical"
            defaultValue="overview"
            className="flex flex-col gap-4"
          >
            <div className="w-full overflow-x-auto pb-2">
              <TabsList>
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="analytics">Analytics</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="overview" className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  title="总执行次数"
                  value={data.metrics.totalExecutions}
                  description={`最近 ${data.metrics.rangeDays} 天正式业务执行`}
                  icon={<Activity aria-hidden="true" />}
                  valueTestId="dashboard-metric-total"
                  valueClassName="font-mono text-2xl font-bold tabular-nums"
                />
                <MetricCard
                  title="执行成功率"
                  value={
                    data.metrics.successRate === null ? '—' : `${data.metrics.successRate}%`
                  }
                  description="已完成 / 已终态执行"
                  icon={<CheckCircle2 aria-hidden="true" />}
                  valueTestId="dashboard-metric-success-rate"
                  valueClassName="font-mono text-2xl font-bold tabular-nums"
                />
                <MetricCard
                  title="可用 Agent"
                  value={data.metrics.availableAgents}
                  description="当前已发布的 Native Agent 资源"
                  icon={<Bot aria-hidden="true" />}
                  valueTestId="dashboard-metric-agents"
                  valueClassName="font-mono text-2xl font-bold tabular-nums"
                />
                <MetricCard
                  title="平均执行耗时"
                  value={formatDuration(data.metrics.avgDurationSeconds)}
                  description="已完成执行的平均耗时"
                  icon={<Clock aria-hidden="true" />}
                  valueTestId="dashboard-metric-avg-duration"
                  valueClassName="font-mono text-2xl font-bold tabular-nums"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
                <Card className="col-span-1 lg:col-span-4">
                  <CardHeader>
                    <CardTitle>执行趋势</CardTitle>
                    <CardDescription>
                      最近 {data.metrics.rangeDays} 天 Agent 与工作流执行次数
                    </CardDescription>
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

            <TabsContent value="analytics" className="flex flex-col gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>执行与成功趋势</CardTitle>
                  <CardDescription>
                    最近 {data.metrics.rangeDays} 天执行总数与成功完成对比
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-2 sm:px-6">
                  <AnalyticsTrendChart data={data.trend} />
                </CardContent>
              </Card>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  title="待人工处理"
                  value={data.counts.pendingTasks}
                  description="尚未处理的人工任务"
                  icon={<Inbox aria-hidden="true" />}
                  valueTestId="dashboard-count-pending"
                  valueClassName={
                    data.counts.pendingTasks > 0
                      ? 'font-mono text-2xl font-bold tabular-nums text-warning'
                      : 'font-mono text-2xl font-bold tabular-nums'
                  }
                />
                <MetricCard
                  title="未结束执行"
                  value={data.counts.activeRuns}
                  description="等待执行、执行中及待人工"
                  icon={<Activity aria-hidden="true" />}
                  valueTestId="dashboard-count-active"
                  valueClassName="font-mono text-2xl font-bold tabular-nums"
                />
                <MetricCard
                  title="近24小时失败"
                  value={data.counts.failedStartedLast24h}
                  description="近24小时发起且当前为失败的执行"
                  icon={<AlertTriangle aria-hidden="true" />}
                  valueTestId="dashboard-count-failed"
                  valueClassName={
                    data.counts.failedStartedLast24h > 0
                      ? 'font-mono text-2xl font-bold tabular-nums text-destructive'
                      : 'font-mono text-2xl font-bold tabular-nums'
                  }
                />
                <MetricCard
                  title="已发布业务流程"
                  value={data.counts.publishedWorkflows}
                  description="可交付使用的流程模板"
                  icon={<Workflow aria-hidden="true" />}
                  valueTestId="dashboard-count-published"
                  valueClassName="font-mono text-2xl font-bold tabular-nums"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
                <Card className="col-span-1 lg:col-span-4">
                  <CardHeader>
                    <CardTitle>执行状态分布</CardTitle>
                    <CardDescription>
                      最近 {data.metrics.rangeDays} 天各终态与进行中状态占比
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <SimpleBarList
                      items={data.statusBreakdown.map((item) => ({
                        name: STATUS_LABELS[item.status] ?? item.status,
                        value: item.count,
                      }))}
                      barClass="bg-primary"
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
                      barClass="bg-muted-foreground"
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
