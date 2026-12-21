import { useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useParams } from 'react-router-dom';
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
import { selectReplaySnapshot, selectRunMetrics } from '../features/runtime/view-models.ts';
import { useRunData } from '../hooks/useRunStream.ts';
import {
  CanvasWorkspaceProvider,
  getFocusedNodeId,
  useCanvasWorkspace,
} from '../stores/runtime-store.ts';

export function ReplayPage() {
  return (
    <CanvasWorkspaceProvider mode="replay">
      <ReplayPageInner />
    </CanvasWorkspaceProvider>
  );
}

function ReplayPageInner() {
  const { runId } = useParams<{ runId: string }>();
  const focus = useCanvasWorkspace((s) => s.focus);
  const replayCursor = useCanvasWorkspace((s) => s.replayCursor);
  const setReplayCursor = useCanvasWorkspace((s) => s.setReplayCursor);
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const clearFocus = useCanvasWorkspace((s) => s.clearExecutionFocus);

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

  useEffect(() => {
    setReplayCursor(null);
    clearFocus();
  }, [runId, setReplayCursor, clearFocus]);

  const {
    runRecord,
    dsl: versionDsl,
    snapshot: latestSnapshot,
    events: replayEvents,
    error,
    retry,
  } = useRunData(runId, { live: false, includeEvents: true });

  const effectiveCursor =
    replayCursor === null
      ? replayEvents.length
      : Math.max(0, Math.min(replayCursor, replayEvents.length));

  const replaySnapshot = useMemo(() => {
    if (!runId || !runRecord) return latestSnapshot;
    if (replayEvents.length === 0) return latestSnapshot;
    return selectReplaySnapshot({
      runId,
      workflowId: runRecord.workflowId,
      workflowVersionId: runRecord.workflowVersionId,
      events: replayEvents,
      cursor: effectiveCursor,
    });
  }, [runId, runRecord, latestSnapshot, replayEvents, effectiveCursor]);

  const metrics = selectRunMetrics(versionDsl, replaySnapshot);

  return (
    <WorkspaceLayout
      toolbar={
        <div
          data-testid="run-summary-bar"
          className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4 text-xs"
        >
          <div className="flex items-center gap-5">
            <span className="font-mono font-semibold">回放 · {runId}</span>
            <StatusBadge data-testid="run-status" status={metrics.status} />
            <span>事件序号: {metrics.appliedSeq}</span>
            <span>返工次数: {metrics.reworkCount}</span>
            {replaySnapshot?.usage && replaySnapshot.usage.invocationsWithUsage > 0 && (
              <span
                data-testid="run-usage-badge"
                title={`输入 ${replaySnapshot.usage.inputTokens.toLocaleString()} / 输出 ${replaySnapshot.usage.outputTokens.toLocaleString()}`}
                className="rounded border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
              >
                Tokens: {replaySnapshot.usage.totalTokens.toLocaleString()}
                {replaySnapshot.usage.credits > 0
                  ? ` · ${replaySnapshot.usage.credits} credits`
                  : ''}
              </span>
            )}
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
              <ExecutionTraceTree dsl={versionDsl} snapshot={replaySnapshot} />
            </ResizablePanel>
            <ResizableHandle withHandle />
          </>
        )}

        <ResizablePanel
          defaultSize={versionDsl && selectedNodeId ? '50%' : versionDsl ? '80%' : '100%'}
          minSize="35%"
        >
          <div className="flex h-full flex-col overflow-hidden">
            <div className="flex-1 overflow-hidden">
              {error ? (
                <div className="p-6">
                  <ErrorState title="加载历史回放失败" error={error} onRetry={retry} />
                </div>
              ) : versionDsl ? (
                <WorkflowCanvas dsl={versionDsl} snapshot={replaySnapshot} />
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
                  onClick={() => setReplayCursor(Math.max(0, effectiveCursor - 1))}
                  disabled={effectiveCursor <= 0}
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> 上一步
                </Button>
                <span data-testid="replay-cursor-label" className="w-28 shrink-0 font-mono">
                  {effectiveCursor} / {replayEvents.length}
                </span>
                <Slider
                  data-testid="replay-slider"
                  min={0}
                  max={replayEvents.length}
                  step={1}
                  value={[effectiveCursor]}
                  onValueChange={(vals) => {
                    if (vals[0] !== undefined) setReplayCursor(vals[0]);
                  }}
                  className="flex-1"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setReplayCursor(Math.min(replayEvents.length, effectiveCursor + 1))
                  }
                  disabled={effectiveCursor >= replayEvents.length}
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
                nodeId={selectedNodeId}
                attempt={focusedAttempt}
                invocationId={focusedInvocationId}
                snapshot={replaySnapshot}
                pendingHumanTasks={[]}
                onClose={() => setSelectedNodeId(null)}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </WorkspaceLayout>
  );
}
