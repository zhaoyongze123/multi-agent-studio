import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useParams } from 'react-router-dom';
import type { WorkflowDSL } from '@studio/workflow-dsl';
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
import { Slider } from '../components/ui/slider.tsx';
import { ExecutionInspector } from '../components/workflow/ExecutionInspector.tsx';
import { studioApi } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export function ReplayPage() {
  const { runId } = useParams<{ runId: string }>();
  const [versionDsl, setVersionDsl] = useState<WorkflowDSL | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const { loadReplay, seekReplay, snapshot, replayEvents, replayCursor, selectedNodeId } =
    useRuntimeStore();

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        const [snapRes, eventsRes] = await Promise.all([
          studioApi.getRunSnapshot(runId),
          studioApi.getRunEvents(runId, 0),
        ]);
        if (cancelled) return;
        setVersionDsl(snapRes.dsl);
        loadReplay(runId, snapRes.run.workflowId, snapRes.run.workflowVersionId, eventsRes.events);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, reloadNonce, loadReplay]);

  const reworkEdgeIds = (versionDsl?.edges ?? []).filter((e) => e.isRework).map((e) => e.id);
  const reworkCount = reworkEdgeIds.reduce(
    (sum, id) => sum + (snapshot?.edges[id]?.traversedCount ?? 0),
    0,
  );

  return (
    <WorkspaceLayout
      toolbar={
        <div
          data-testid="run-summary-bar"
          className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4 text-xs"
        >
          <div className="flex items-center gap-5">
            <span className="font-mono font-semibold">回放 · {runId}</span>
            <StatusBadge data-testid="run-status" status={snapshot?.status ?? 'pending'} />
            <span>事件序号: {snapshot?.appliedSeq ?? 0}</span>
            <span>返工次数: {reworkCount}</span>
          </div>
          <span className="text-[11px] text-[var(--muted-foreground)]">
            历史回放仅基于事件快照重建，不会重新调用任何 Agent
          </span>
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
          <div className="flex h-full flex-col overflow-hidden">
            <div className="flex-1 overflow-hidden">
              {error ? (
                <div className="p-6">
                  <ErrorState
                    title="加载历史回放失败"
                    error={error}
                    onRetry={() => setReloadNonce((n) => n + 1)}
                  />
                </div>
              ) : versionDsl ? (
                <WorkflowCanvas dsl={versionDsl} />
              ) : (
                <div className="h-full p-6">
                  <Skeleton className="h-full w-full" />
                </div>
              )}
            </div>

            {replayEvents.length > 0 && (
              <div className="flex items-center gap-3 border-t border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-xs">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => seekReplay(replayCursor - 1)}
                  disabled={replayCursor <= 0}
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> 上一步
                </Button>
                <span data-testid="replay-cursor-label" className="w-28 shrink-0 font-mono">
                  {replayCursor} / {replayEvents.length}
                </span>
                <Slider
                  data-testid="replay-slider"
                  min={0}
                  max={replayEvents.length}
                  step={1}
                  value={[replayCursor]}
                  onValueChange={(vals) => {
                    if (vals[0] !== undefined) seekReplay(vals[0]);
                  }}
                  className="flex-1"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => seekReplay(replayCursor + 1)}
                  disabled={replayCursor >= replayEvents.length}
                >
                  下一步 <ChevronRight className="h-3.5 w-3.5" />
                </Button>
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
                pendingHumanTasks={[]}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </WorkspaceLayout>
  );
}
