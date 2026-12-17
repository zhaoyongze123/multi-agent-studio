import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { ExternalLink, Play } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ExecutionEvent } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { AgentInspector } from '../components/inspector/AgentInspector.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { EmptyState } from '../components/ui/empty-state.tsx';
import { Input } from '../components/ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx';
import { studioApi } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export function WorkspacePage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialWorkflowId = searchParams.get('workflowId');

  const workflowsQuery = useQuery({ queryKey: ['workflows'], queryFn: studioApi.listWorkflows });
  const publishedWorkflows = (workflowsQuery.data?.workflows ?? []).filter(
    (w) => w.status === 'published' && w.publishedVersionId,
  );

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeRunDsl, setActiveRunDsl] = useState<WorkflowDSL | null>(null);

  const { setMode, setSnapshot, applyLiveEvent, snapshot } = useRuntimeStore();

  useEffect(() => {
    setMode('live');
  }, [setMode]);

  useEffect(() => {
    if (selectedWorkflowId) return;
    if (initialWorkflowId && publishedWorkflows.some((w) => w.id === initialWorkflowId)) {
      setSelectedWorkflowId(initialWorkflowId);
    } else if (publishedWorkflows[0]) {
      setSelectedWorkflowId(publishedWorkflows[0].id);
    }
  }, [initialWorkflowId, publishedWorkflows, selectedWorkflowId]);

  const selectedWorkflow = publishedWorkflows.find((w) => w.id === selectedWorkflowId);
  const dsl = selectedWorkflow?.draftDsl ?? null;

  const { register, handleSubmit, reset } = useForm<Record<string, string>>();

  useEffect(() => {
    if (!dsl) return;
    const defaults: Record<string, string> = {};
    for (const input of dsl.inputs) {
      defaults[input.key] = '';
    }
    reset(defaults);
  }, [dsl, reset]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: studioApi.listHumanTasks,
    refetchInterval: activeRunId ? 2000 : false,
  });

  // Subscribe to real SSE for the launched run
  useEffect(() => {
    if (!activeRunId) return;
    let source: EventSource | null = null;
    let cancelled = false;

    (async () => {
      const snapRes = await studioApi.getRunSnapshot(activeRunId);
      if (cancelled) return;
      setActiveRunDsl(snapRes.dsl);
      setSnapshot(snapRes.snapshot);

      const afterSeq = snapRes.snapshot?.appliedSeq ?? 0;
      source = new EventSource(`/api/runs/${activeRunId}/events?afterSeq=${afterSeq}`);
      source.onmessage = (msg) => {
        try {
          const ev = JSON.parse(msg.data) as ExecutionEvent;
          applyLiveEvent(ev);
          if (ev.type === 'human.waiting' || ev.type === 'workflow.completed' || ev.type === 'workflow.failed') {
            queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
            queryClient.invalidateQueries({ queryKey: ['runs'] });
          }
        } catch {
          // ignore
        }
      };
    })();

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [activeRunId, applyLiveEvent, queryClient, setSnapshot]);

  const onSubmit = async (values: Record<string, string>) => {
    if (!selectedWorkflow) return;
    const res = await studioApi.startRun(selectedWorkflow.id, values);
    setActiveRunId(res.runId);
    queryClient.invalidateQueries({ queryKey: ['runs'] });
  };

  const displayDsl = activeRunDsl ?? dsl;

  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Left Dynamic Task Submission Panel */}
      <aside className="flex w-80 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--card)] p-4">
        <h1 className="text-sm font-semibold">协作工作台</h1>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium">选择已发布流程</label>
            <Select
              value={selectedWorkflowId}
              onValueChange={(val) => {
                setSelectedWorkflowId(val);
                setActiveRunId(null);
                setActiveRunDsl(null);
                setSnapshot(null);
              }}
            >
              <SelectTrigger data-testid="workspace-workflow-select">
                <SelectValue placeholder="请选择业务流程" />
              </SelectTrigger>
              <SelectContent>
                {publishedWorkflows.map((wf) => (
                  <SelectItem key={wf.id} value={wf.id}>
                    {wf.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {dsl ? (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              {dsl.inputs.map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-xs font-medium">
                    {field.key}
                    {field.required && <span className="ml-0.5 text-rose-500">*</span>}
                  </label>
                  <Input
                    data-testid={`workspace-input-${field.key}`}
                    placeholder={field.description ?? `请输入 ${field.key}`}
                    {...register(field.key, { required: field.required })}
                  />
                </div>
              ))}

              <Button type="submit" className="w-full" data-testid="workspace-submit-btn">
                <Play className="h-3.5 w-3.5" /> 启动协作执行
              </Button>
            </form>
          ) : (
            <EmptyState title="暂无已发布流程" description="请先在流程中心发布至少一个流程" />
          )}

          {activeRunId && snapshot && (
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px]">{activeRunId}</span>
                <Badge
                  data-testid="workspace-run-status"
                  variant={
                    snapshot.status === 'completed'
                      ? 'success'
                      : snapshot.status === 'waiting_human'
                        ? 'warning'
                        : 'info'
                  }
                >
                  {snapshot.status}
                </Badge>
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)]">
                已接收事件 {snapshot.appliedSeq} 条 · 产物 {snapshot.artifacts.length} 份
              </div>
              <Link
                to={`/executions/${activeRunId}`}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--primary)] hover:underline"
              >
                打开实时监控详情 <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Center Live Collaborative Canvas */}
      <div className="relative flex flex-1 flex-col overflow-hidden">
        {displayDsl ? (
          <WorkflowCanvas dsl={displayDsl} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState title="请选择流程并提交任务" />
          </div>
        )}
      </div>

      {/* Right Inspector */}
      {displayDsl && (
        <AgentInspector
          dsl={displayDsl}
          pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
          onResolveHumanTask={async (taskId, response) => {
            await studioApi.resolveHumanTask(taskId, response);
            queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
          }}
        />
      )}
    </div>
  );
}
