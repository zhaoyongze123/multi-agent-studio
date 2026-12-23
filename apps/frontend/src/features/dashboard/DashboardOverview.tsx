import type { ReactNode } from 'react';
import { ArrowRight, CheckCircle2, Play, Workflow } from 'lucide-react';
import type { DashboardSnapshot } from '@studio/contracts';
import { Link } from '@tanstack/react-router';
import { StatusBadge } from '../../components/composite/StatusBadge.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../../components/ui/empty.tsx';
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
export function runLabel(status: string): string | undefined {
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
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b">
          <CardTitle id={id} className="flex min-w-0 items-center gap-2">
            {title}
            {count !== undefined && <Badge variant="secondary">{count} 项</Badge>}
          </CardTitle>
          <CardAction>
            <Button asChild variant="ghost" size="sm">
              <Link to={link}>
                {linkLabel}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">{children}</CardContent>
      </Card>
    </section>
  );
}

const rowClass = 'flex flex-wrap items-center justify-between gap-3 px-1 py-3';
const rowListClass = 'divide-y divide-border';

export function DashboardPublishedWorkflowsCard({ data }: { data: DashboardSnapshot }) {
  const { counts, publishedWorkflows } = data;
  return (
    <Section
      id="dashboard-workflows-title"
      title="已发布业务流程"
      count={counts.publishedWorkflows}
      link="/workflows"
      linkLabel="流程中心"
    >
      {publishedWorkflows.length === 0 ? (
        <Empty className="border-0 p-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Workflow aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>暂无可发起的业务流程</EmptyTitle>
            <EmptyDescription>
              在流程中心创建并发布流程后，即可从这里打开流程或通过应用交付使用。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              <Link to="/workflows">前往流程中心</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <ul className={rowListClass} data-testid="dashboard-workflows-list">
            {publishedWorkflows.map((wf) => (
              <li key={wf.workflowId} className={rowClass}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="break-words text-sm font-medium">{wf.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      v{wf.versionNumber}
                    </span>
                  </div>
                  {wf.description && (
                    <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">
                      {wf.description}
                    </p>
                  )}
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link
                    to="/studio/$workflowId"
                    params={{ workflowId: wf.workflowId }}
                    aria-label={`打开流程：${wf.name}`}
                  >
                    <Play data-icon="inline-start" />
                    打开流程
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            最近发布的 {publishedWorkflows.length} 项；共 {counts.publishedWorkflows} 项。
          </p>
        </>
      )}
    </Section>
  );
}

export function DashboardPendingTasksCard({ data }: { data: DashboardSnapshot }) {
  const { counts, pendingTasks } = data;
  return (
    <Section
      id="dashboard-pending-title"
      title="需要人工关注"
      count={counts.pendingTasks}
      link="/inbox"
      linkLabel="待办中心"
    >
      {pendingTasks.length === 0 ? (
        <Empty className="border-0 p-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CheckCircle2 aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>暂无待人工处理的任务</EmptyTitle>
            <EmptyDescription>需要人工判断或补充信息的任务会出现在这里。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <ul className={rowListClass} data-testid="dashboard-pending-list">
            {pendingTasks.map((task) => (
              <li key={task.taskId} className={rowClass}>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{task.nodeLabel || '人工介入'}</p>
                  <p className="mt-1 break-words text-xs text-muted-foreground">
                    {task.workflowName}
                  </p>
                  <time
                    dateTime={task.createdAt}
                    className="mt-1 block text-xs tabular-nums text-muted-foreground"
                  >
                    {dashboardDate(task.createdAt)}
                  </time>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link
                    to="/executions/$runId"
                    params={{ runId: task.runId }}
                    aria-label={`查看执行：${task.nodeLabel || '人工介入'}，${task.workflowName}，${dashboardDate(task.createdAt)}`}
                  >
                    查看执行
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            按等待时间从早到晚展示 {pendingTasks.length} 项；共 {counts.pendingTasks} 项待处理。
          </p>
        </>
      )}
    </Section>
  );
}

export function DashboardRecentRunsCard({ data }: { data: DashboardSnapshot }) {
  const { counts, recentRuns } = data;
  return (
    <Section id="dashboard-recent-title" title="最近执行" link="/executions" linkLabel="执行中心">
      {recentRuns.length === 0 ? (
        <Empty className="border-0 p-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Play aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>还没有执行记录</EmptyTitle>
            <EmptyDescription>
              通过 Chat 应用或流程设计器测试发起任务后，这里会显示执行状态与查看入口。
            </EmptyDescription>
          </EmptyHeader>
          {counts.publishedWorkflows > 0 && (
            <EmptyContent>
              <Button asChild variant="outline">
                <Link to="/workflows">前往流程中心</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <>
          <ul className={rowListClass} data-testid="dashboard-runs-list">
            {recentRuns.map((run) => (
              <li key={run.runId} className={rowClass}>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{run.workflowName}</p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{run.versionNumber === null ? '版本未知' : `v${run.versionNumber}`}</span>
                    <time dateTime={run.startedAt} className="tabular-nums">
                      开始于 {dashboardDate(run.startedAt)}
                    </time>
                  </div>
                </div>
                <StatusBadge status={run.status} label={runLabel(run.status)} />
                <Button asChild variant="ghost" size="sm">
                  <Link
                    to="/executions/$runId"
                    params={{ runId: run.runId }}
                    aria-label={`查看执行：${run.workflowName}，${dashboardDate(run.startedAt)}`}
                  >
                    查看详情
                    <ArrowRight data-icon="inline-end" />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            按开始时间倒序展示最近 {recentRuns.length} 次执行；执行完成不代表业务审批已通过。
          </p>
        </>
      )}
    </Section>
  );
}

export function DashboardLoading() {
  return (
    <div
      role="status"
      aria-label="正在加载首页"
      className="flex flex-col gap-4"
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
