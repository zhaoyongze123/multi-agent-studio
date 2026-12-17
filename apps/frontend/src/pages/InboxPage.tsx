import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { EmptyState } from '../components/ui/empty-state.tsx';
import { Input } from '../components/ui/input.tsx';
import { studioApi } from '../lib/api.ts';

export function InboxPage() {
  const queryClient = useQueryClient();
  const tasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: studioApi.listHumanTasks,
    refetchInterval: 3000,
  });
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const tasks = tasksQuery.data?.tasks ?? [];
  const pendingTasks = tasks.filter((t) => t.status === 'pending');
  const resolvedTasks = tasks.filter((t) => t.status !== 'pending');

  const updateField = (taskId: string, key: string, val: string) => {
    setFormValues((prev) => ({
      ...prev,
      [taskId]: { ...(prev[taskId] ?? {}), [key]: val },
    }));
  };

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <h1 className="text-lg font-semibold">待办中心</h1>

        <div className="space-y-3">
          {pendingTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6 text-emerald-500" />}
              title="当前没有待处理的人工任务"
              description="当工作流运行到人工确认或超限异常介入节点时，待办将自动出现在这里。"
            />
          ) : (
            pendingTasks.map((task) => {
              const fields =
                task.formSchema.length > 0
                  ? task.formSchema
                  : [
                      { key: 'decision', type: 'string', required: true, description: '处理结论' },
                      { key: 'comment', type: 'string', required: false, description: '备注说明' },
                    ];

              return (
                <Card key={task.taskId} data-testid={`inbox-task-${task.taskId}`}>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-orange-500" />
                        {task.nodeLabel}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">待处理</Badge>
                        <Link
                          to={`/executions/${task.runId}`}
                          className="font-mono text-[11px] font-normal text-[var(--primary)] hover:underline"
                        >
                          {task.runId}
                        </Link>
                      </div>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <p className="text-[var(--muted-foreground)]">{task.prompt}</p>

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {fields.map((f) => (
                        <div key={f.key}>
                          <label className="mb-1 block font-medium">{f.description ?? f.key}</label>
                          <Input
                            data-testid={`inbox-input-${task.taskId}-${f.key}`}
                            value={formValues[task.taskId]?.[f.key] ?? ''}
                            onChange={(e) => updateField(task.taskId, f.key, e.target.value)}
                            placeholder={`请输入 ${f.key}`}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end">
                      <Button
                        variant="success"
                        data-testid={`inbox-resolve-${task.taskId}`}
                        disabled={busyTaskId === task.taskId}
                        onClick={async () => {
                          setBusyTaskId(task.taskId);
                          try {
                            const payload: Record<string, unknown> = {};
                            for (const f of fields) {
                              payload[f.key] = formValues[task.taskId]?.[f.key] || '已确认处理';
                            }
                            await studioApi.resolveHumanTask(task.taskId, payload);
                            await queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
                            await queryClient.invalidateQueries({ queryKey: ['runs'] });
                          } finally {
                            setBusyTaskId(null);
                          }
                        }}
                      >
                        {busyTaskId === task.taskId ? '提交中...' : '确认处理并恢复流程'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        {resolvedTasks.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-[var(--muted-foreground)]">已处理记录</h2>
            {resolvedTasks.slice(0, 5).map((task) => (
              <div
                key={task.taskId}
                className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-xs"
              >
                <span>
                  {task.nodeLabel} · <span className="font-mono text-[11px]">{task.runId}</span>
                </span>
                <Badge variant="success">{task.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
