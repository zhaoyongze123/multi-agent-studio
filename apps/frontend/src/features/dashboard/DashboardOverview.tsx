import type { ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Inbox,
  Play,
  Workflow,
} from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import type { DashboardSnapshot } from '@studio/contracts';
import { EmptyState } from '../../components/composite/EmptyState.tsx';
import { StatusBadge } from '../../components/composite/StatusBadge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Card, CardContent, CardHeader } from '../../components/ui/card.tsx';
import { Skeleton } from '../../components/ui/skeleton.tsx';
import { formatDateTime } from '../../lib/format-time.ts';

export function dashboardDate(value: string): string {
  return formatDateTime(value);
}

const knownRunStatuses = new Set([
  'pending',
  'running',
  'waiting_human',
  'completed',
  'failed',
  'cancelled',
]);
function runLabel(status: string): string | undefined {
  if (status === 'completed') return '执行完成';
  if (status === 'pending') return '等待执行';
  return knownRunStatuses.has(status) ? undefined : '未知状态';
}

function Section({
  id,
  title,
  link,
  linkLabel,
  count,
  children,
}: {
  id: string;
  title: string;
  link: string;
  linkLabel: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <Card className="h-full shadow-none">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] pb-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 id={id} className="text-sm font-semibold">
              {title}
            </h2>
            {count !== undefined && (
              <span className="text-xs tabular-nums text-[var(--muted-foreground)]">
                {count} 项
              </span>
            )}
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link to={link}>
              {linkLabel}
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">{children}</CardContent>
      </Card>
    </section>
  );
}

const rowClass = 'flex flex-wrap items-center justify-between gap-3 px-1 py-3';
const rowListClass = 'divide-y divide-[var(--border)]';

export function DashboardPublishedWorkflowsCard({ data }: { data: DashboardSnapshot }) {
  return (
    <Section
      id="published-workflows-heading"
      title="已发布流程"
      link="/workflows"
      linkLabel="查看全部流程"
      count={data.counts.publishedWorkflows}
    >
      {data.publishedWorkflows.length === 0 ? (
        <EmptyState
          title="暂无已发布流程"
          description="请前往流程中心设计并发布工作流。"
          className="py-6"
        />
      ) : (
        <ul className={rowListClass}>
          {data.publishedWorkflows.map((wf) => (
            <li key={wf.workflowId} className={rowClass}>
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Workflow className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{wf.name}</span>
                </div>
                {wf.description && (
                  <p className="truncate text-[11px] text-muted-foreground">{wf.description}</p>
                )}
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={`/workspace?workflowId=${wf.workflowId}`}>
                  <Play className="h-3.5 w-3.5" />
                  运行
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function DashboardPendingTasksCard({ data }: { data: DashboardSnapshot }) {
  return (
    <Section
      id="pending-tasks-heading"
      title="待我处理的人工任务"
      link="/inbox"
      linkLabel="进入待办中心"
      count={data.counts.pendingTasks}
    >
      {data.pendingTasks.length === 0 ? (
        <EmptyState
          title="暂无待办任务"
          description="所有人工确认节点均已处理完毕。"
          className="py-6"
        />
      ) : (
        <ul className={rowListClass}>
          {data.pendingTasks.map((task) => (
            <li key={task.taskId} className={rowClass}>
              <div className="min-w-0 space-y-0.5">
                <div className="truncate text-xs font-medium">{task.nodeLabel}</div>
                <div className="text-[11px] text-muted-foreground">
                  {task.workflowName} · {dashboardDate(task.createdAt)}
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/inbox">处理</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function DashboardRecentRunsCard({ data }: { data: DashboardSnapshot }) {
  return (
    <Section
      id="recent-runs-heading"
      title="最近执行记录"
      link="/executions"
      linkLabel="进入执行中心"
    >
      {data.recentRuns.length === 0 ? (
        <EmptyState
          title="暂无执行记录"
          description="从已发布流程发起一次运行后即可在此追踪状态。"
          className="py-6"
        />
      ) : (
        <ul className={rowListClass}>
          {data.recentRuns.map((run) => (
            <li key={run.runId} className={rowClass}>
              <div className="min-w-0 space-y-0.5">
                <div className="truncate text-xs font-medium">{run.workflowName}</div>
                <div className="text-[11px] text-muted-foreground">
                  {run.runId} · {dashboardDate(run.startedAt)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={run.status} label={runLabel(run.status)} />
                <Button asChild variant="ghost" size="sm">
                  <Link to={`/executions/${run.runId}`}>详情</Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function DashboardLoading() {
  return (
    <div
      role="status"
      aria-label="正在加载首页"
      className="space-y-4"
      data-testid="dashboard-loading"
    >
      <span className="sr-only">正在加载首页</span>
      <Skeleton className="h-28 w-full" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function DashboardOverview({ data }: { data: DashboardSnapshot }) {
  const { counts, pendingTasks, publishedWorkflows, recentRuns } = data;
  const metrics = [
    {
      id: 'pending',
      label: '待人工处理',
      value: counts.pendingTasks,
      detail: '尚未处理的人工任务',
      icon: Inbox,
      emphasis: counts.pendingTasks > 0 ? 'text-[var(--warning)]' : 'text-[var(--foreground)]',
    },
    {
      id: 'active',
      label: '未结束执行',
      value: counts.activeRuns,
      detail: '等待执行、执行中及待人工',
      icon: Activity,
      emphasis: 'text-[var(--foreground)]',
    },
    {
      id: 'failed',
      label: '近24小时失败',
      value: counts.failedStartedLast24h,
      detail: '近24小时发起且当前为失败的执行',
      icon: AlertTriangle,
      emphasis:
        counts.failedStartedLast24h > 0 ? 'text-[var(--destructive)]' : 'text-[var(--foreground)]',
    },
  ];

  return (
    <>
      <section aria-label="任务概况">
        <Card className="overflow-hidden shadow-none">
          <dl className="grid grid-cols-1 divide-y divide-[var(--border)] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {metrics.map(({ id, label, value, detail, icon: Icon, emphasis }) => (
              <div key={id} className="min-w-0 px-5 py-4">
                <dt className="flex items-center gap-2 text-sm font-medium">
                  <Icon aria-hidden="true" className="h-4 w-4 text-[var(--muted-foreground)]" />
                  {label}
                </dt>
                <dd
                  data-testid={`dashboard-count-${id}`}
                  className={`mt-1 text-3xl font-semibold font-mono tabular-nums ${emphasis}`}
                >
                  {value}
                </dd>
                <dd className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {detail}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section
          id="dashboard-pending-title"
          title="需要人工关注"
          count={counts.pendingTasks}
          link="/inbox"
          linkLabel="待办中心"
        >
          {pendingTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 aria-hidden="true" className="h-5 w-5" />}
              title="暂无待人工处理的任务"
              description="需要人工判断或补充信息的任务会出现在这里。"
              className="border-0 py-8"
            />
          ) : (
            <>
              <ul className={rowListClass} data-testid="dashboard-pending-list">
                {pendingTasks.map((task) => (
                  <li key={task.taskId} className={rowClass}>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">
                        {task.nodeLabel || '人工介入'}
                      </p>
                      <p className="mt-1 break-words text-xs text-[var(--muted-foreground)]">
                        {task.workflowName}
                      </p>
                      <time
                        dateTime={task.createdAt}
                        className="mt-1 block text-xs tabular-nums text-[var(--muted-foreground)]"
                      >
                        {dashboardDate(task.createdAt)}
                      </time>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to={`/executions/${encodeURIComponent(task.runId)}`}
                        aria-label={`查看执行：${task.nodeLabel || '人工介入'}，${task.workflowName}，${dashboardDate(task.createdAt)}`}
                      >
                        查看执行
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-[var(--muted-foreground)]">
                按等待时间从早到晚展示 {pendingTasks.length} 项；共 {counts.pendingTasks} 项待处理。
              </p>
            </>
          )}
        </Section>

        <Section
          id="dashboard-workflows-title"
          title="已发布业务流程"
          count={counts.publishedWorkflows}
          link="/workflows"
          linkLabel="流程中心"
        >
          {publishedWorkflows.length === 0 ? (
            <EmptyState
              icon={<Workflow aria-hidden="true" className="h-5 w-5" />}
              title="暂无可发起的业务流程"
              description="在流程中心创建并发布流程后，即可从这里发起任务。"
              className="border-0 py-8"
              action={
                <Button asChild variant="outline">
                  <Link to="/workflows">前往流程中心</Link>
                </Button>
              }
            />
          ) : (
            <>
              <ul className={rowListClass} data-testid="dashboard-workflows-list">
                {publishedWorkflows.map((wf) => (
                  <li key={wf.workflowId} className={rowClass}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="break-words text-sm font-medium">{wf.name}</span>
                        <span className="text-xs tabular-nums text-[var(--muted-foreground)]">
                          v{wf.versionNumber}
                        </span>
                      </div>
                      {wf.description && (
                        <p className="mt-1 break-words text-xs leading-relaxed text-[var(--muted-foreground)]">
                          {wf.description}
                        </p>
                      )}
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to={`/workspace?workflowId=${encodeURIComponent(wf.workflowId)}`}
                        aria-label={`发起任务：${wf.name}`}
                      >
                        <Play aria-hidden="true" className="h-3.5 w-3.5" />
                        发起任务
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-[var(--muted-foreground)]">
                最近发布的 {publishedWorkflows.length} 项；共 {counts.publishedWorkflows} 项。
              </p>
            </>
          )}
        </Section>
      </div>

      <Section id="dashboard-recent-title" title="最近执行" link="/executions" linkLabel="执行中心">
        {recentRuns.length === 0 ? (
          <EmptyState
            title="还没有执行记录"
            description="发起业务任务后，这里会显示执行状态与查看入口。"
            className="border-0 py-8"
            action={
              counts.publishedWorkflows > 0 ? (
                <Button asChild variant="outline">
                  <Link to="/workspace">前往协作工作台</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <ul className={rowListClass} data-testid="dashboard-runs-list">
              {recentRuns.map((run) => (
                <li key={run.runId} className={rowClass}>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium">{run.workflowName}</p>
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
                      <span>
                        {run.versionNumber === null ? '版本未知' : `v${run.versionNumber}`}
                      </span>
                      <time dateTime={run.startedAt} className="tabular-nums">
                        开始于 {dashboardDate(run.startedAt)}
                      </time>
                    </div>
                  </div>
                  <StatusBadge status={run.status} label={runLabel(run.status)} />
                  <Button asChild variant="ghost" size="sm">
                    <Link
                      to={`/executions/${encodeURIComponent(run.runId)}`}
                      aria-label={`查看执行：${run.workflowName}，${dashboardDate(run.startedAt)}`}
                    >
                      查看详情
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-[var(--muted-foreground)]">
              按开始时间倒序展示最近 {recentRuns.length} 次执行；执行完成不代表业务审批已通过。
            </p>
          </>
        )}
      </Section>
    </>
  );
}
