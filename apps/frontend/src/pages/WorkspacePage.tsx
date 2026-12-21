import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { resolveWorkflowInputs } from '@studio/workflow-dsl';
import { TaskProgressList } from '../components/blocks/ai-elements/TaskProgressList.tsx';
import { DynamicSchemaForm } from '../components/composite/DynamicSchemaForm.tsx';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { WorkspaceLayout } from '../components/layout/WorkspaceLayout.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.tsx';
import { ExecutionInspector } from '../components/workflow/ExecutionInspector.tsx';
import { runSnapshotQueryKey, useRunStream } from '../hooks/useRunStream.ts';
import { studioApi } from '../lib/api.ts';
import {
  CanvasWorkspaceProvider,
  getFocusedNodeId,
  useCanvasWorkspace,
} from '../stores/runtime-store.ts';

export function WorkspacePage() {
  return (
    <CanvasWorkspaceProvider mode="live">
      <WorkspacePageInner />
    </CanvasWorkspaceProvider>
  );
}

function WorkspacePageInner() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialWorkflowId = searchParams.get('workflowId');

  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: () => studioApi.listWorkflows(),
  });
  const publishedWorkflows = (workflowsQuery.data?.workflows ?? []).filter(
    (w) => w.status === 'published' && w.publishedVersionId && w.publishedDsl,
  );

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [submittingRun, setSubmittingRun] = useState(false);

  const selectedNodeId = useCanvasWorkspace((s) => getFocusedNodeId(s.focus));
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const clearFocus = useCanvasWorkspace((s) => s.clearExecutionFocus);

  useEffect(() => {
    if (selectedWorkflowId) return;
    if (initialWorkflowId && publishedWorkflows.some((w) => w.id === initialWorkflowId)) {
      setSelectedWorkflowId(initialWorkflowId);
    } else if (publishedWorkflows[0]) {
      setSelectedWorkflowId(publishedWorkflows[0].id);
    }
  }, [initialWorkflowId, publishedWorkflows, selectedWorkflowId]);

  const selectedWorkflow = publishedWorkflows.find((w) => w.id === selectedWorkflowId);
  const publishedDsl = selectedWorkflow?.publishedDsl ?? null;

  const {
    dsl: activeRunDsl,
    snapshot,
    humanTasks,
    connectionState,
    error: streamError,
    retry: retryStream,
  } = useRunStream(activeRunId);

  const runStatus = snapshot?.status;
  const appliedSeq = snapshot?.appliedSeq ?? 0;
  const artifactCount = snapshot?.artifacts.length ?? 0;

  const handleStartRun = async (values: Record<string, unknown>) => {
    if (!selectedWorkflow || submittingRun) return;
    setSubmittingRun(true);
    try {
      const res = await studioApi.startRun(selectedWorkflow.id, values);
      setActiveRunId(res.runId);
      toast.success('已启动多智能体协作执行');
      await queryClient.invalidateQueries({ queryKey: ['runs'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '启动流程失败');
    } finally {
      setSubmittingRun(false);
    }
  };

  const displayDsl = activeRunDsl ?? publishedDsl;

  return (
    <WorkspaceLayout>
      {/* Left Dynamic Task Submission Panel */}
      <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[var(--card)] p-4">
        <div className="flex items-center justify-between">
          <h1 className="text-sm font-semibold">协作工作台</h1>
          {selectedWorkflow?.publishedVersionNumber && (
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              v{selectedWorkflow.publishedVersionNumber}
            </span>
          )}
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium">选择已发布流程</label>
            <Select
              value={selectedWorkflowId}
              onValueChange={(val) => {
                setSelectedWorkflowId(val);
                setActiveRunId(null);
                clearFocus();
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

          {workflowsQuery.isError ? (
            <ErrorState
              error={workflowsQuery.error}
              onRetry={() => void workflowsQuery.refetch()}
            />
          ) : publishedDsl ? (
            <DynamicSchemaForm
              fields={resolveWorkflowInputs(publishedDsl)}
              submitLabel="启动协作执行"
              submitting={submittingRun}
              onSubmit={handleStartRun}
              testIdPrefix="workspace-input"
              submitTestId="workspace-submit-btn"
            />
          ) : (
            <EmptyState title="暂无已发布流程" description="请先在流程中心发布至少一个流程" />
          )}

          {streamError && (
            <ErrorState title="实时流连接异常" error={streamError} onRetry={retryStream} />
          )}

          {activeRunId && runStatus && (
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px]">{activeRunId}</span>
                <StatusBadge data-testid="workspace-run-status" status={runStatus} />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                <span>
                  事件 {appliedSeq} 条 · 产物 {artifactCount} 份
                </span>
                <StatusBadge status={connectionState} />
              </div>
              <Link
                to={`/executions/${activeRunId}`}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--primary)] hover:underline"
              >
                打开实时监控详情 <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          )}

          {activeRunId && displayDsl && (
            <TaskProgressList
              dsl={displayDsl}
              snapshot={snapshot}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
            />
          )}
        </div>
      </aside>

      {/* Center Live Collaborative Canvas */}
      <div className="relative flex flex-1 flex-col overflow-hidden">
        {displayDsl ? (
          <WorkflowCanvas dsl={displayDsl} snapshot={snapshot} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState title="请选择流程并提交任务" />
          </div>
        )}
      </div>

      {/* Right Execution Inspector */}
      {displayDsl && (
        <ExecutionInspector
          dsl={displayDsl}
          runId={activeRunId}
          nodeId={selectedNodeId}
          snapshot={snapshot}
          pendingHumanTasks={humanTasks}
          onClose={() => setSelectedNodeId(null)}
          onResolveHumanTask={async (taskId, response) => {
            await studioApi.resolveHumanTask(taskId, response);
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(activeRunId) }),
              queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
            ]);
          }}
        />
      )}
    </WorkspaceLayout>
  );
}
