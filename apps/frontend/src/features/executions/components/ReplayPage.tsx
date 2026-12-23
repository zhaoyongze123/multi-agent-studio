import { useEffect, useMemo, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { ExecutionTraceTree } from '@/components/blocks/trace/ExecutionTraceTree';
import { ErrorState } from '@/components/composite/ErrorState';
import { WorkflowCanvas } from '@/components/graph/WorkflowCanvas';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/upstream/drawer';
import { ExecutionInspector } from '@/components/workflow/ExecutionInspector';
import { selectReplaySnapshot, selectRunMetrics } from '@/features/runtime/view-models';
import { useRunData } from '@/hooks/useRunStream';
import { useViewportMode } from '@/hooks/useViewportMode';
import { cn } from '@/lib/utils';
import { CanvasWorkspaceProvider, useCanvasWorkspace } from '@/stores/runtime-store';
import { deriveFocusContext } from '../adapters';
import { ReplayControlBar } from './ReplayControlBar';
import { ReplayToolbar } from './ReplayToolbar';

export function ReplayPage() {
  return (
    <CanvasWorkspaceProvider mode="replay">
      <ReplayPageInner />
    </CanvasWorkspaceProvider>
  );
}

function ReplayPageInner() {
  const { runId } = useParams({ strict: false }) as { runId?: string };
  const viewportMode = useViewportMode();
  const isCompactViewport = viewportMode !== 'desktop';
  const [compactTab, setCompactTab] = useState<'topology' | 'trace'>('topology');

  const focus = useCanvasWorkspace((s) => s.focus);
  const replayCursor = useCanvasWorkspace((s) => s.replayCursor);
  const setReplayCursor = useCanvasWorkspace((s) => s.setReplayCursor);
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const clearFocus = useCanvasWorkspace((s) => s.clearExecutionFocus);
  const { selectedNodeId, focusedAttempt, focusedInvocationId } = deriveFocusContext(focus);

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

  const replayControlBar = (
    <ReplayControlBar
      cursor={effectiveCursor}
      total={replayEvents.length}
      onCursorChange={setReplayCursor}
    />
  );

  return (
    <WorkspaceLayout
      toolbar={<ReplayToolbar runId={runId} metrics={metrics} usage={replaySnapshot?.usage} />}
    >
      {isCompactViewport ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {versionDsl && (
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-3 py-1.5">
              <Tabs
                value={compactTab}
                onValueChange={(v) => setCompactTab(v as 'topology' | 'trace')}
              >
                <TabsList className="h-8">
                  <TabsTrigger value="topology" className="text-xs">
                    历史拓扑
                  </TabsTrigger>
                  <TabsTrigger value="trace" className="text-xs">
                    执行轨迹
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <span className="text-[11px] text-[var(--muted-foreground)]">只读快照重建</span>
            </div>
          )}

          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div
              aria-hidden={compactTab !== 'topology' || undefined}
              className={cn(
                'absolute inset-0 h-full w-full overflow-hidden',
                compactTab !== 'topology' && 'pointer-events-none invisible',
              )}
            >
              {error ? (
                <div className="p-4">
                  <ErrorState title="加载历史回放失败" error={error} onRetry={retry} />
                </div>
              ) : versionDsl ? (
                <WorkflowCanvas dsl={versionDsl} snapshot={replaySnapshot} compact />
              ) : (
                <div className="h-full p-4">
                  <Skeleton className="h-full w-full" />
                </div>
              )}
            </div>

            {versionDsl && compactTab === 'trace' && (
              <div className="h-full overflow-y-auto bg-[var(--card)]">
                <ExecutionTraceTree dsl={versionDsl} snapshot={replaySnapshot} />
              </div>
            )}
          </div>

          {replayControlBar}

          <Drawer
            open={Boolean(versionDsl && selectedNodeId)}
            onOpenChange={(open) => {
              if (!open) setSelectedNodeId(null);
            }}
          >
            <DrawerContent className="flex h-[82dvh] max-h-[85dvh] flex-col pb-safe">
              <DrawerHeader className="sr-only">
                <DrawerTitle>历史回放节点详情</DrawerTitle>
                <DrawerDescription>查看回放游标下的节点执行快照</DrawerDescription>
              </DrawerHeader>
              {versionDsl && selectedNodeId && (
                <div className="min-h-0 flex-1 overflow-y-auto">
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
                </div>
              )}
            </DrawerContent>
          </Drawer>
        </div>
      ) : (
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

              {replayControlBar}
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
      )}
    </WorkspaceLayout>
  );
}
