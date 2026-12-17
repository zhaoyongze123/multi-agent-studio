import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { validateWorkflow, type WorkflowDSL } from '@studio/workflow-dsl';
import { ConfirmDialog } from '../components/composite/ConfirmDialog.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { WorkspaceLayout } from '../components/layout/WorkspaceLayout.tsx';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '../components/ui/resizable.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { NodeConfigForm } from '../components/workflow/NodeConfigForm.tsx';
import { NodePalette, type PaletteNodeType } from '../features/studio/NodePalette.tsx';
import { StudioTestConsole } from '../features/studio/StudioTestConsole.tsx';
import { StudioToolbar } from '../features/studio/StudioToolbar.tsx';
import { studioApi } from '../lib/api.ts';
import { createNodeByType } from '../lib/dsl-utils.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export function StudioPage() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const queryClient = useQueryClient();
  const setMode = useRuntimeStore((s) => s.setMode);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);

  const [dsl, setDsl] = useState<WorkflowDSL | null>(null);
  const [undoStack, setUndoStack] = useState<WorkflowDSL[]>([]);
  const [redoStack, setRedoStack] = useState<WorkflowDSL[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [pendingDeleteDsl, setPendingDeleteDsl] = useState<WorkflowDSL | null>(null);

  useEffect(() => {
    setMode('design');
  }, [setMode]);

  const wfQuery = useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => studioApi.getWorkflow(workflowId!),
    enabled: Boolean(workflowId),
  });

  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

  useEffect(() => {
    if (wfQuery.data?.workflow && !dsl) {
      setDsl(wfQuery.data.workflow.draftDsl);
    }
  }, [wfQuery.data, dsl]);

  const commitDsl = (next: WorkflowDSL) => {
    if (dsl) {
      setUndoStack((prev) => [...prev.slice(-19), dsl]);
      setRedoStack([]);
    }
    setDsl(next);
  };

  const handleDslChangeFromCanvas = (next: WorkflowDSL) => {
    if (dsl && next.nodes.length < dsl.nodes.length) {
      const removedIds = new Set(
        dsl.nodes.filter((n) => !next.nodes.some((nn) => nn.id === n.id)).map((n) => n.id),
      );
      const hasEdges = dsl.edges.some(
        (e) => removedIds.has(e.source) || removedIds.has(e.target),
      );
      if (hasEdges) {
        setPendingDeleteDsl(next);
        return;
      }
    }
    commitDsl(next);
  };

  const handleUndo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev || !dsl) return;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, dsl]);
    setDsl(prev);
  };

  const handleRedo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next || !dsl) return;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, dsl]);
    setDsl(next);
  };

  const validation = useMemo(() => (dsl ? validateWorkflow(dsl) : null), [dsl]);
  const invalidNodeIds = useMemo(
    () =>
      new Set(
        (validation?.issues ?? [])
          .filter((i) => i.severity === 'error' && i.nodeId)
          .map((i) => i.nodeId!),
      ),
    [validation],
  );

  const handleAddNode = (type: PaletteNodeType) => {
    if (!dsl) return;
    const defaultAgentId = agentsQuery.data?.agents[0]?.agentId ?? '';
    const newNode = createNodeByType(type, defaultAgentId);
    const offset = dsl.nodes.length * 40;
    commitDsl({
      ...dsl,
      nodes: [...dsl.nodes, newNode],
      layout: {
        ...dsl.layout,
        [newNode.id]: { x: 240 + (offset % 320), y: 120 + (offset % 180) },
      },
    });
    setSelectedNodeId(newNode.id);
  };

  const handleSave = async () => {
    if (!dsl || saving) return;
    setSaving(true);
    try {
      await studioApi.saveWorkflow(dsl.workflowId, dsl);
      setStatusMsg('草稿已保存');
      toast.success('草稿已保存');
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存草稿失败');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!dsl || publishing) return;
    setPublishing(true);
    try {
      await studioApi.saveWorkflow(dsl.workflowId, dsl);
      const res = await studioApi.publishWorkflow(dsl.workflowId);
      setStatusMsg(`已发布版本 v${res.versionNumber}`);
      toast.success(`已发布版本 v${res.versionNumber}`);
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发布流程失败');
    } finally {
      setPublishing(false);
    }
  };

  if (wfQuery.isError) {
    return (
      <div className="p-6">
        <ErrorState title="加载流程失败" error={wfQuery.error} onRetry={() => void wfQuery.refetch()} />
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
          workflowId={dsl.workflowId}
          workflowName={dsl.meta.name}
          valid={Boolean(validation?.valid)}
          issueCount={validation?.issues.length ?? 0}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          saving={saving}
          publishing={publishing}
          testOpen={testOpen}
          statusMsg={statusMsg}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSave={() => void handleSave()}
          onPublish={() => void handlePublish()}
          onToggleTest={() => setTestOpen((v) => !v)}
        />
      }
    >
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize="18%" minSize="14%" maxSize="28%">
          <NodePalette
            issues={validation?.issues ?? []}
            onAddNode={handleAddNode}
            onSelectIssueNode={(nodeId) => setSelectedNodeId(nodeId)}
          />
        </ResizablePanel>

        <ResizableHandle withHandle />

        <ResizablePanel defaultSize={selectedNodeId ? '52%' : '82%'} minSize="35%">
          {testOpen ? (
            <ResizablePanelGroup orientation="vertical" className="h-full w-full">
              <ResizablePanel defaultSize="60%" minSize="35%">
                <div className="h-full w-full overflow-hidden">
                  <WorkflowCanvas
                    dsl={dsl}
                    invalidNodeIds={invalidNodeIds}
                    onDslChange={handleDslChangeFromCanvas}
                  />
                </div>
              </ResizablePanel>
              <ResizableHandle withHandle />
              <ResizablePanel defaultSize="40%" minSize="22%">
                <StudioTestConsole
                  workflowId={dsl.workflowId}
                  dsl={dsl}
                  valid={Boolean(validation?.valid)}
                  onClose={() => setTestOpen(false)}
                  onSelectNode={(nodeId) => setSelectedNodeId(nodeId)}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="h-full w-full overflow-hidden">
              <WorkflowCanvas
                dsl={dsl}
                invalidNodeIds={invalidNodeIds}
                onDslChange={handleDslChangeFromCanvas}
              />
            </div>
          )}
        </ResizablePanel>

        {selectedNodeId && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="30%" minSize="22%" maxSize="45%">
              <NodeConfigForm
                className="flex h-full w-full flex-col bg-[var(--card)]"
                dsl={dsl}
                agents={agentsQuery.data?.agents ?? []}
                onUpdateNodeLabel={(nodeId, label) => {
                  commitDsl({
                    ...dsl,
                    nodes: dsl.nodes.map((n) => (n.id === nodeId ? { ...n, label } : n)),
                  });
                }}
                onUpdateAgentBinding={(nodeId, agentId) => {
                  commitDsl({
                    ...dsl,
                    nodes: dsl.nodes.map((n) =>
                      n.id === nodeId && n.type === 'agent'
                        ? {
                            ...n,
                            config: {
                              ...n.config,
                              agentRef: { ...n.config.agentRef, workbenchAgentId: agentId },
                            },
                          }
                        : n,
                    ),
                  });
                }}
                onUpdateSessionPolicy={(nodeId, sessionPolicy) => {
                  commitDsl({
                    ...dsl,
                    nodes: dsl.nodes.map((n) =>
                      n.id === nodeId && n.type === 'agent'
                        ? { ...n, config: { ...n.config, sessionPolicy } }
                        : n,
                    ),
                  });
                }}
                onUpdateConditionConfig={(nodeId, config) => {
                  commitDsl({
                    ...dsl,
                    nodes: dsl.nodes.map((n) =>
                      n.id === nodeId && n.type === 'condition' ? { ...n, config } : n,
                    ),
                  });
                }}
                onUpdateLoopMaxIterations={(nodeId, maxIterations) => {
                  commitDsl({
                    ...dsl,
                    nodes: dsl.nodes.map((n) =>
                      n.id === nodeId && n.type === 'loop'
                        ? { ...n, config: { ...n.config, maxIterations } }
                        : n,
                    ),
                  });
                }}
                onUpdateNodeInstruction={(nodeId, templateText, refs) => {
                  commitDsl({
                    ...dsl,
                    nodes: dsl.nodes.map((n) =>
                      n.id === nodeId && n.type === 'agent'
                        ? {
                            ...n,
                            config: {
                              ...n.config,
                              instructionTemplate: {
                                kind: 'template',
                                template: templateText,
                                refs,
                              },
                            },
                          }
                        : n,
                    ),
                  });
                }}
                onAddEdge={(sourceId, targetId, sourcePort, label) => {
                  if (
                    dsl.edges.some(
                      (e) =>
                        e.source === sourceId &&
                        e.target === targetId &&
                        (e.sourcePort ?? '') === (sourcePort ?? ''),
                    )
                  ) {
                    return;
                  }
                  commitDsl({
                    ...dsl,
                    edges: [
                      ...dsl.edges,
                      {
                        id: `e_${Date.now().toString(36)}`,
                        source: sourceId,
                        target: targetId,
                        ...(sourcePort ? { sourcePort } : {}),
                        ...(label ? { label } : {}),
                      },
                    ],
                  });
                }}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>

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
