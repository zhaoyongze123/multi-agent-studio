import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { useRunStream } from '../hooks/useRunStream.ts';
import { studioApi } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export function LiveExecutionPage() {
  const { runId } = useParams<{ runId: string }>();
  const queryClient = useQueryClient();
  const setMode = useRuntimeStore((s) => s.setMode);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const runStatus = useRuntimeStore((s) => s.snapshot?.status);
  const appliedSeq = useRuntimeStore((s) => s.snapshot?.appliedSeq ?? 0);
  const artifactCount = useRuntimeStore((s) => s.snapshot?.artifacts.length ?? 0);

  useEffect(() => {
    setMode('live');
  }, [setMode]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks', runId],
    queryFn: () => studioApi.listHumanTasks(runId!),
    enabled: Boolean(runId),
    refetchInterval: 2000,
  });

  const { dsl: versionDsl, connectionState, error, retry } = useRunStream(runId);

  const reworkEdgeIds = (versionDsl?.edges ?? []).filter((e) => e.isRework).map((e) => e.id);
  const reworkCount = useRuntimeStore((s) =>
    reworkEdgeIds.reduce((sum, id) => sum + (s.snapshot?.edges[id]?.traversedCount ?? 0), 0),
  );

  return (
    <WorkspaceLayout
      toolbar={
        <div
          data-testid="run-summary-bar"
          className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4 text-xs"
        >
          <div className="flex items-center gap-4">
            <span className="font-mono font-semibold">{runId}</span>
            <StatusBadge
              data-testid="run-status"
              status={runStatus ?? 'pending'}
            />
            <StatusBadge status={connectionState} />
            <span>事件序号: {appliedSeq}</span>
            <span>返工次数: {reworkCount}</span>
            <span>产物: {artifactCount} 份</span>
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
              <ExecutionTraceTree dsl={versionDsl} />
            </ResizablePanel>
            <ResizableHandle withHandle />
          </>
        )}

        <ResizablePanel defaultSize={versionDsl && selectedNodeId ? '50%' : versionDsl ? '80%' : '100%'} minSize="35%">
          <div className="h-full w-full overflow-hidden">
            {error ? (
              <div className="p-6">
                <ErrorState title="加载运行实例失败" error={error} onRetry={retry} />
              </div>
            ) : versionDsl ? (
              <WorkflowCanvas dsl={versionDsl} />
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
                pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
                onResolveHumanTask={async (taskId, response) => {
                  await studioApi.resolveHumanTask(taskId, response);
                  await queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
                  await queryClient.invalidateQueries({ queryKey: ['human-tasks', runId] });
                }}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </WorkspaceLayout>
  );
}
