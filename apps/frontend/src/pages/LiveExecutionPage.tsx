import { useQueryClient } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ExecutionTraceTree } from '../components/blocks/trace/ExecutionTraceTree.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { WorkspaceLayout } from '../components/layout/WorkspaceLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '../components/ui/resizable.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { ExecutionInspector } from '../components/workflow/ExecutionInspector.tsx';
import { selectRunMetrics } from '../features/runtime/view-models.ts';
import { runSnapshotQueryKey, useRunStream } from '../hooks/useRunStream.ts';
import { studioApi } from '../lib/api.ts';
import {
  CanvasWorkspaceProvider,
  getFocusedNodeId,
  useCanvasWorkspace,
} from '../stores/runtime-store.ts';

export function LiveExecutionPage() {
  return (
    <CanvasWorkspaceProvider mode="live">
      <LiveExecutionPageInner />
    </CanvasWorkspaceProvider>
  );
}

function LiveExecutionPageInner() {
  const { runId } = useParams<{ runId: string }>();
  const queryClient = useQueryClient();
  const focus = useCanvasWorkspace((s) => s.focus);
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const selectedNodeId = getFocusedNodeId(focus);
  const focusedAttempt =
    focus?.target.kind === 'node' || focus?.target.kind === 'activity'
      ? focus.target.attempt
      : undefined;
  const focusedInvocationId =
    focus?.target.kind === 'node'
      ? focus.target.invocationId
      : focus?.target.kind === 'activity'
        ? focus.target.id
        : undefined;

  const {
    dsl: versionDsl,
    snapshot,
    humanTasks,
    connectionState,
    error,
    retry,
  } = useRunStream(runId);

  const metrics = selectRunMetrics(versionDsl, snapshot);

  return (
    <WorkspaceLayout
      toolbar={
        <div
          data-testid="run-summary-bar"
          className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4 text-xs"
        >
          <div className="flex items-center gap-4">
            <span className="font-mono font-semibold">{runId}</span>
            <StatusBadge data-testid="run-status" status={metrics.status} />
            <StatusBadge status={connectionState} />
            <span>事件序号: {metrics.appliedSeq}</span>
            <span>返工次数: {metrics.reworkCount}</span>
            <span>产物: {metrics.artifactCount} 份</span>
            {snapshot?.usage && snapshot.usage.invocationsWithUsage > 0 && (
              <span
                data-testid="run-usage-badge"
                title={`输入 ${snapshot.usage.inputTokens.toLocaleString()} / 输出 ${snapshot.usage.outputTokens.toLocaleString()}`}
                className="rounded border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
              >
                Tokens: {snapshot.usage.totalTokens.toLocaleString()}
                {snapshot.usage.credits > 0 ? ` · ${snapshot.usage.credits} credits` : ''}
              </span>
            )}
          </div>

          {runId && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/replay/${runId}`}>
                <History className="h-3.5 w-3.5" /> 打开历史回放
              </Link>
            </Button>
          )}
        </div>
      }
    >
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        {versionDsl && (
          <>
            <ResizablePanel defaultSize="20%" minSize="15%" maxSize="30%">
              <ExecutionTraceTree dsl={versionDsl} snapshot={snapshot} />
            </ResizablePanel>
            <ResizableHandle withHandle />
          </>
        )}

        <ResizablePanel
          defaultSize={versionDsl && selectedNodeId ? '50%' : versionDsl ? '80%' : '100%'}
          minSize="35%"
        >
          <div className="h-full w-full overflow-hidden">
            {error ? (
              <div className="p-6">
                <ErrorState title="加载运行实例失败" error={error} onRetry={retry} />
              </div>
            ) : versionDsl ? (
              <WorkflowCanvas dsl={versionDsl} snapshot={snapshot} />
            ) : (
              <div className="flex h-full flex-col gap-3 p-6">
                <Skeleton className="h-full w-full" />
              </div>
            )}
          </div>
        </ResizablePanel>

        {versionDsl && selectedNodeId && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="30%" minSize="22%" maxSize="45%">
              <ExecutionInspector
                className="flex h-full w-full flex-col bg-[var(--card)]"
                dsl={versionDsl}
                runId={runId}
                nodeId={selectedNodeId}
                attempt={focusedAttempt}
                invocationId={focusedInvocationId}
                snapshot={snapshot}
                pendingHumanTasks={humanTasks}
                onClose={() => setSelectedNodeId(null)}
                onResolveHumanTask={async (taskId, response) => {
                  await studioApi.resolveHumanTask(taskId, response);
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(runId) }),
                    queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
                  ]);
                }}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </WorkspaceLayout>
  );
}
