import { useState } from 'react';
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
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs.tsx';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '../components/ui/upstream/drawer.tsx';
import { ExecutionInspector } from '../components/workflow/ExecutionInspector.tsx';
import { selectRunMetrics } from '../features/runtime/view-models.ts';
import { runSnapshotQueryKey, useRunStream } from '../hooks/useRunStream.ts';
import { useViewportMode } from '../hooks/useViewportMode.ts';
import { studioApi } from '../lib/api.ts';
import { cn } from '../lib/utils.ts';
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
  const viewportMode = useViewportMode();
  const isCompactViewport = viewportMode !== 'desktop';
  const [compactTab, setCompactTab] = useState<'topology' | 'trace'>('topology');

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

  const handleResolveHumanTask = async (taskId: string, response: Record<string, unknown>) => {
    await studioApi.resolveHumanTask(taskId, response);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(runId) }),
      queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
    ]);
  };

  return (
    <WorkspaceLayout
      toolbar={
        <div
          data-testid="run-summary-bar"
          className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs sm:px-4"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
            <span className="max-w-[180px] truncate font-mono font-semibold sm:max-w-none">
              {runId}
            </span>
            <StatusBadge data-testid="run-status" status={metrics.status} />
            <StatusBadge status={connectionState} />
            <span className="hidden sm:inline">事件序号: {metrics.appliedSeq}</span>
            <span className="hidden md:inline">返工次数: {metrics.reworkCount}</span>
            <span className="hidden md:inline">产物: {metrics.artifactCount} 份</span>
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
            <Button asChild variant="outline" size="sm" className="h-8 shrink-0 text-xs">
              <Link to={`/replay/${runId}`}>
                <History className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">打开历史回放</span>
                <span className="sm:hidden">回放</span>
              </Link>
            </Button>
          )}
        </div>
      }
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
                    实时拓扑
                  </TabsTrigger>
                  <TabsTrigger value="trace" className="text-xs">
                    执行轨迹
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                点击节点查看详情
              </span>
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
                  <ErrorState title="加载运行实例失败" error={error} onRetry={retry} />
                </div>
              ) : versionDsl ? (
                <WorkflowCanvas dsl={versionDsl} snapshot={snapshot} compact />
              ) : (
                <div className="flex h-full flex-col gap-3 p-4">
                  <Skeleton className="h-full w-full" />
                </div>
              )}
            </div>

            {versionDsl && compactTab === 'trace' && (
              <div className="h-full overflow-y-auto bg-[var(--card)]">
                <ExecutionTraceTree dsl={versionDsl} snapshot={snapshot} />
              </div>
            )}
          </div>

          <Drawer
            open={Boolean(versionDsl && selectedNodeId)}
            onOpenChange={(open) => {
              if (!open) setSelectedNodeId(null);
            }}
          >
            <DrawerContent className="flex h-[82dvh] max-h-[85dvh] flex-col pb-safe">
              <DrawerHeader className="sr-only">
                <DrawerTitle>节点执行详情</DrawerTitle>
                <DrawerDescription>查看当前节点的执行输入、输出与人工确认</DrawerDescription>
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
                    snapshot={snapshot}
                    pendingHumanTasks={humanTasks}
                    onClose={() => setSelectedNodeId(null)}
                    onResolveHumanTask={handleResolveHumanTask}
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
                  onResolveHumanTask={handleResolveHumanTask}
                />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
      )}
    </WorkspaceLayout>
  );
}
