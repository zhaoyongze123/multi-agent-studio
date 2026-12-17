import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, Bot, Inbox, Play, Workflow as WorkflowIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { studioApi } from '../lib/api.ts';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { EmptyState } from '../components/ui/empty-state.tsx';

export function DashboardPage() {
  const workflowsQuery = useQuery({ queryKey: ['workflows'], queryFn: studioApi.listWorkflows });
  const runsQuery = useQuery({ queryKey: ['runs'], queryFn: studioApi.listRuns });
  const tasksQuery = useQuery({ queryKey: ['human-tasks'], queryFn: studioApi.listHumanTasks });
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

  const workflows = workflowsQuery.data?.workflows ?? [];
  const runs = runsQuery.data?.runs ?? [];
  const pendingTasks = (tasksQuery.data?.tasks ?? []).filter((t) => t.status === 'pending');
  const agents = agentsQuery.data?.agents ?? [];

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold tracking-tight">概览首页</h1>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/workflows">
                <WorkflowIcon className="h-3.5 w-3.5" /> 流程中心
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/workspace">
                <Play className="h-3.5 w-3.5" /> 进入协作工作台
              </Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>已发布流程</span>
                <WorkflowIcon className="h-4 w-4 text-[var(--primary)]" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {workflows.filter((w) => w.status === 'published').length}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>近期执行任务</span>
                <Activity className="h-4 w-4 text-emerald-500" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{runs.length}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>待人工处理</span>
                <Inbox className="h-4 w-4 text-orange-500" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{pendingTasks.length}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>可用 Agent</span>
                <Bot className="h-4 w-4 text-indigo-500" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{agents.length}</div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>可用业务流程</span>
                <Link to="/workflows" className="text-xs font-normal text-[var(--primary)] hover:underline">
                  查看全部
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {workflows.length === 0 ? (
                <EmptyState title="暂无工作流" />
              ) : (
                workflows.slice(0, 5).map((wf) => (
                  <div
                    key={wf.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-semibold">{wf.name}</span>
                        <Badge variant={wf.status === 'published' ? 'success' : 'default'}>
                          {wf.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--muted-foreground)]">
                        {wf.description}
                      </p>
                    </div>
                    <div className="ml-3 flex shrink-0 gap-1.5">
                      <Button asChild variant="outline" size="sm">
                        <Link to={`/studio/${wf.id}`}>设计</Link>
                      </Button>
                      {wf.publishedVersionId && (
                        <Button asChild size="sm">
                          <Link to={`/workspace?workflowId=${wf.id}`}>运行</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>近期运行记录</span>
                <Link to="/executions" className="text-xs font-normal text-[var(--primary)] hover:underline">
                  执行中心
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {runs.length === 0 ? (
                <EmptyState title="暂无执行记录" description="前往协作工作台提交任务即可启动真实工作流" />
              ) : (
                runs.slice(0, 5).map((run) => (
                  <Link
                    key={run.id}
                    to={`/executions/${run.id}`}
                    className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3 transition-colors hover:bg-[var(--muted)]/50"
                  >
                    <div>
                      <div className="font-mono text-xs font-medium">{run.id}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        事件 {run.latestSeq} 条
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          run.status === 'completed'
                            ? 'success'
                            : run.status === 'waiting_human'
                              ? 'warning'
                              : run.status === 'failed'
                                ? 'danger'
                                : 'info'
                        }
                      >
                        {run.status}
                      </Badge>
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
