import { useEffect, useState } from 'react';
import { useAdminSearchParams as useSearchParams } from '@/lib/admin-router';
import { toast } from 'sonner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { ExecutionInspector } from '@/components/workflow/ExecutionInspector';
import { useRunStream } from '@/hooks/useRunStream';
import {
  CanvasWorkspaceProvider,
  getFocusedNodeId,
  useCanvasWorkspace,
} from '@/stores/runtime-store';
import { workspaceApi } from './api';
import { WorkspaceCanvasStage } from './components/WorkspaceCanvasStage';
import { WorkspaceLeftPanel } from './components/WorkspaceLeftPanel';
import { useWorkspaceCacheInvalidation, useWorkspaceWorkflowsQuery } from './queries';

export function WorkspacePage() {
  return (
    <CanvasWorkspaceProvider mode="live">
      <WorkspacePageInner />
    </CanvasWorkspaceProvider>
  );
}

function WorkspacePageInner() {
  const [searchParams] = useSearchParams();
  const initialWorkflowId = searchParams.get('workflowId');

  const workflowsQuery = useWorkspaceWorkflowsQuery();
  const publishedWorkflows = (workflowsQuery.data?.workflows ?? []).filter(
    (w) => w.status === 'published' && w.publishedVersionId && w.publishedDsl,
  );

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [submittingRun, setSubmittingRun] = useState(false);

  const selectedNodeId = useCanvasWorkspace((s) => getFocusedNodeId(s.focus));
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const clearFocus = useCanvasWorkspace((s) => s.clearExecutionFocus);
  const { invalidateRuns, invalidateAfterHumanTask } = useWorkspaceCacheInvalidation();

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
      const res = await workspaceApi.startRun(selectedWorkflow.id, values);
      setActiveRunId(res.runId);
      toast.success('已启动多智能体协作执行');
      await invalidateRuns();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '启动流程失败');
    } finally {
      setSubmittingRun(false);
    }
  };

  const displayDsl = activeRunDsl ?? publishedDsl;

  return (
    <WorkspaceLayout>
      <WorkspaceLeftPanel
        publishedWorkflows={publishedWorkflows}
        selectedWorkflow={selectedWorkflow}
        selectedWorkflowId={selectedWorkflowId}
        onSelectWorkflow={(workflowId) => {
          setSelectedWorkflowId(workflowId);
          setActiveRunId(null);
          clearFocus();
        }}
        publishedDsl={publishedDsl}
        submittingRun={submittingRun}
        onStartRun={handleStartRun}
        isWorkflowsError={workflowsQuery.isError}
        workflowsError={workflowsQuery.error}
        onRetryWorkflows={() => void workflowsQuery.refetch()}
        streamError={streamError}
        onRetryStream={retryStream}
        activeRunId={activeRunId}
        runStatus={runStatus}
        appliedSeq={appliedSeq}
        artifactCount={artifactCount}
        connectionState={connectionState}
        displayDsl={displayDsl}
        snapshot={snapshot}
        selectedNodeId={selectedNodeId}
        onSelectNode={setSelectedNodeId}
      />

      <WorkspaceCanvasStage dsl={displayDsl} snapshot={snapshot} />

      {displayDsl && (
        <ExecutionInspector
          dsl={displayDsl}
          runId={activeRunId}
          nodeId={selectedNodeId}
          snapshot={snapshot}
          pendingHumanTasks={humanTasks}
          onClose={() => setSelectedNodeId(null)}
          onResolveHumanTask={async (taskId, response) => {
            await workspaceApi.resolveHumanTask(taskId, response);
            await invalidateAfterHumanTask(activeRunId);
          }}
        />
      )}
    </WorkspaceLayout>
  );
}
