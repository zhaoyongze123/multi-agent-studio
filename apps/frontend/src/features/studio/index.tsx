import { useCallback, useEffect, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { toast } from 'sonner';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { AdminBackButton } from '@/applications/admin/components/AdminBackButton';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { ErrorState } from '@/components/composite/ErrorState';
import { WorkflowCanvas } from '@/components/graph/WorkflowCanvas';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Skeleton } from '@/components/ui/skeleton';
import { useRunSnapshot } from '@/hooks/useRunStream';
import { useViewportMode } from '@/hooks/useViewportMode';
import { createNodeByType, getSourcePorts } from '@/lib/dsl-utils';
import {
  CanvasWorkspaceProvider,
  getFocusedNodeId,
  useCanvasWorkspace,
} from '@/stores/runtime-store';
import { StudioEdgePanel } from './components/StudioEdgePanel';
import { StudioMobileCanvas } from './components/StudioMobileCanvas';
import { StudioNodePanel } from './components/StudioNodePanel';
import { addNodeCommand, connectEdgeCommand } from './graph-commands';
import { NodePalette, type PaletteNodeType } from './NodePalette';
import { useStudioAgentsQuery, useWorkflowQuery, useWorkflowSummariesQuery } from './queries';
import { StudioTestConsole } from './StudioTestConsole';
import { StudioToolbar } from './StudioToolbar';
import { useDslHistory } from './useDslHistory';
import { useStudioValidation } from './useStudioValidation';
import { useWorkflowPersistence } from './useWorkflowPersistence';

export function StudioPage() {
  return (
    <CanvasWorkspaceProvider mode="design">
      <StudioPageInner />
    </CanvasWorkspaceProvider>
  );
}

function StudioPageInner() {
  const { workflowId } = useParams({ strict: false }) as { workflowId?: string };
  const viewportMode = useViewportMode();
  const isCompactViewport = viewportMode !== 'desktop';
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const selectedNodeId = useCanvasWorkspace((s) => getFocusedNodeId(s.focus));

  const { dsl, setDsl, commitDsl, undoStack, redoStack, handleUndo, handleRedo } = useDslHistory();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [activeTestRunId, setActiveTestRunId] = useState<string | null>(null);
  const [pendingDeleteDsl, setPendingDeleteDsl] = useState<WorkflowDSL | null>(null);
  const testRunSnapshot = useRunSnapshot(testOpen ? activeTestRunId : null);
  const { statusMsg, saving, publishing, handleSave, handlePublish } = useWorkflowPersistence(dsl);

  const wfQuery = useWorkflowQuery(workflowId);
  const agentsQuery = useStudioAgentsQuery();
  const workflowsQuery = useWorkflowSummariesQuery();

  useEffect(() => {
    if (wfQuery.data?.workflow && !dsl) {
      setDsl(wfQuery.data.workflow.draftDsl);
    }
  }, [wfQuery.data, dsl, setDsl]);

  const handleDslChangeFromCanvas = (next: WorkflowDSL) => {
    if (selectedEdgeId && !next.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
    if (dsl && next.nodes.length < dsl.nodes.length) {
      const removedIds = new Set(
        dsl.nodes.filter((n) => !next.nodes.some((nn) => nn.id === n.id)).map((n) => n.id),
      );
      const hasEdges = dsl.edges.some((e) => removedIds.has(e.source) || removedIds.has(e.target));
      if (hasEdges) {
        setPendingDeleteDsl(next);
        return;
      }
    }
    commitDsl(next);
  };

  const { validation, invalidNodeIds } = useStudioValidation(
    dsl,
    agentsQuery.data?.agents,
    workflowsQuery.data?.workflows,
  );

  const handleAddNode = (type: PaletteNodeType) => {
    if (!dsl) return;
    const defaultAgentId = agentsQuery.data?.agents[0]?.agentId ?? '';
    const newNode = createNodeByType(type, defaultAgentId);
    const offset = dsl.nodes.length * 40;
    commitDsl(
      addNodeCommand(dsl, newNode, {
        x: 240 + (offset % 320),
        y: 120 + (offset % 180),
      }),
    );
    setSelectedEdgeId(null);
    setSelectedNodeId(newNode.id);
  };

  const handleQuickAddNext = useCallback(
    (sourceNodeId: string, nextType: PaletteNodeType) => {
      if (!dsl) return;
      const defaultAgentId = agentsQuery.data?.agents[0]?.agentId ?? '';
      const newNode = createNodeByType(nextType, defaultAgentId);
      const srcPos = dsl.layout[sourceNodeId] ?? { x: 200, y: 180 };
      const withNode = addNodeCommand(dsl, newNode, {
        x: srcPos.x + 280,
        y: srcPos.y,
      });

      const sourceNode = dsl.nodes.find((n) => n.id === sourceNodeId);
      let sourcePort: string | undefined;
      let edgeLabel: string | undefined;
      if (sourceNode && (sourceNode.type === 'condition' || sourceNode.type === 'parallel')) {
        const ports = getSourcePorts(sourceNode, { defaultBranchLabel: '兜底' });
        const usedPorts = new Set(
          dsl.edges.filter((e) => e.source === sourceNodeId).map((e) => e.sourcePort),
        );
        const free = ports.find((p) => !usedPorts.has(p.id)) ?? ports[0];
        sourcePort = free?.id;
        edgeLabel = free?.label;
      }

      const connected = connectEdgeCommand(withNode, {
        source: sourceNodeId,
        target: newNode.id,
        sourcePort,
        label: edgeLabel,
      });
      commitDsl(connected.ok ? connected.nextDsl : withNode);
      setSelectedEdgeId(null);
      setSelectedNodeId(newNode.id);
    },
    [agentsQuery.data?.agents, commitDsl, dsl, setSelectedNodeId],
  );

  if (wfQuery.isError) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-6">
        <div className="flex">
          <AdminBackButton />
        </div>
        <ErrorState
          title="加载流程失败"
          error={wfQuery.error}
          onRetry={() => void wfQuery.refetch()}
        />
      </div>
    );
  }

  if (!dsl) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="flex-1 w-full" />
      </div>
    );
  }

  return (
    <WorkspaceLayout
      toolbar={
        <StudioToolbar
          workflowName={dsl.meta.name}
          valid={Boolean(validation?.valid)}
          issueCount={validation?.issues.length ?? 0}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          saving={saving}
          publishing={publishing}
          testOpen={testOpen}
          readOnlyCompact={isCompactViewport}
          statusMsg={statusMsg}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSave={() => void handleSave()}
          onPublish={() => void handlePublish()}
          onToggleTest={() => setTestOpen((v) => !v)}
        />
      }
    >
      {isCompactViewport ? (
        <StudioMobileCanvas
          dsl={dsl}
          snapshot={testRunSnapshot ?? null}
          invalidNodeIds={invalidNodeIds}
          selectedNodeId={selectedNodeId}
          agents={agentsQuery.data?.agents}
          onSelectNode={setSelectedNodeId}
          onCanvasNodeSelect={() => setSelectedEdgeId(null)}
        />
      ) : (
        <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
          <ResizablePanel defaultSize="18%" minSize="14%" maxSize="28%">
            <NodePalette
              issues={validation?.issues ?? []}
              onAddNode={handleAddNode}
              onSelectIssueNode={(nodeId) => setSelectedNodeId(nodeId)}
            />
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel
            defaultSize={selectedNodeId || selectedEdgeId ? '52%' : '82%'}
            minSize="35%"
          >
            {testOpen ? (
              <ResizablePanelGroup orientation="vertical" className="h-full w-full">
                <ResizablePanel defaultSize="60%" minSize="35%">
                  <div className="h-full w-full overflow-hidden">
                    <WorkflowCanvas
                      dsl={dsl}
                      snapshot={testRunSnapshot ?? null}
                      invalidNodeIds={invalidNodeIds}
                      onDslChange={handleDslChangeFromCanvas}
                      onNodeSelect={() => setSelectedEdgeId(null)}
                      onEdgeSelect={(edgeId) => {
                        setSelectedEdgeId(edgeId);
                        setSelectedNodeId(null);
                      }}
                    />
                  </div>
                </ResizablePanel>
                <ResizableHandle withHandle />
                <ResizablePanel defaultSize="40%" minSize="22%">
                  <StudioTestConsole
                    workflowId={dsl.workflowId}
                    dsl={dsl}
                    valid={Boolean(validation?.valid)}
                    onClose={() => {
                      setTestOpen(false);
                      setActiveTestRunId(null);
                    }}
                    onActiveRunChange={setActiveTestRunId}
                    onSelectNode={(nodeId) => {
                      setSelectedEdgeId(null);
                      setSelectedNodeId(nodeId);
                    }}
                  />
                </ResizablePanel>
              </ResizablePanelGroup>
            ) : (
              <div className="h-full w-full overflow-hidden">
                <WorkflowCanvas
                  dsl={dsl}
                  invalidNodeIds={invalidNodeIds}
                  onDslChange={handleDslChangeFromCanvas}
                  onQuickAddNext={handleQuickAddNext}
                  onNodeSelect={() => setSelectedEdgeId(null)}
                  onEdgeSelect={(edgeId) => {
                    setSelectedEdgeId(edgeId);
                    setSelectedNodeId(null);
                  }}
                />
              </div>
            )}
          </ResizablePanel>

          {selectedNodeId && (
            <StudioNodePanel
              dsl={dsl}
              agents={agentsQuery.data?.agents ?? []}
              workflows={workflowsQuery.data?.workflows ?? []}
              commitDsl={commitDsl}
            />
          )}

          {!selectedNodeId && selectedEdgeId && (
            <StudioEdgePanel
              dsl={dsl}
              edgeId={selectedEdgeId}
              commitDsl={commitDsl}
              onClose={() => setSelectedEdgeId(null)}
            />
          )}
        </ResizablePanelGroup>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteDsl)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteDsl(null);
        }}
        title="确认删除节点"
        description="该节点存在关联连线，删除后将同时移除相关连线并可能影响下游变量引用，是否继续？"
        confirmLabel="确认删除"
        confirmTestId="confirm-delete-node-btn"
        onConfirm={() => {
          if (pendingDeleteDsl) {
            commitDsl(pendingDeleteDsl);
            setPendingDeleteDsl(null);
            toast.success('节点及相关连线已删除');
          }
        }}
      />
    </WorkspaceLayout>
  );
}
