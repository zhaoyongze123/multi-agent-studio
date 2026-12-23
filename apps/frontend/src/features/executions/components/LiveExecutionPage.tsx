import { useState } from 'react';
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
import { selectRunMetrics } from '@/features/runtime/view-models';
import { useRunStream } from '@/hooks/useRunStream';
import { useViewportMode } from '@/hooks/useViewportMode';
import { cn } from '@/lib/utils';
import { CanvasWorkspaceProvider, useCanvasWorkspace } from '@/stores/runtime-store';
import { deriveFocusContext } from '../adapters';
import { useResolveHumanTask } from '../queries';
import { LiveExecutionToolbar } from './LiveExecutionToolbar';

export function LiveExecutionPage() {
  return (
    <CanvasWorkspaceProvider mode="live">
      <LiveExecutionPageInner />
    </CanvasWorkspaceProvider>
  );
}

function LiveExecutionPageInner() {
  const { runId } = useParams({ strict: false }) as { runId?: string };
  const viewportMode = useViewportMode();
  const isCompactViewport = viewportMode !== 'desktop';
  const [compactTab, setCompactTab] = useState<'topology' | 'trace'>('topology');

  const focus = useCanvasWorkspace((s) => s.focus);
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const { selectedNodeId, focusedAttempt, focusedInvocationId } = deriveFocusContext(focus);

  const {
    dsl: versionDsl,
    snapshot,
    humanTasks,
    connectionState,
    error,
    retry,
  } = useRunStream(runId);

  const metrics = selectRunMetrics(versionDsl, snapshot);
  const handleResolveHumanTask = useResolveHumanTask(runId);

  return (
    <WorkspaceLayout
      toolbar={
        <LiveExecutionToolbar
          runId={runId}
          metrics={metrics}
          connectionState={connectionState}
          usage={snapshot?.usage}
        />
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
              <span className="text-[11px] text-[var(--muted-foreground)]">点击节点查看详情</span>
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
