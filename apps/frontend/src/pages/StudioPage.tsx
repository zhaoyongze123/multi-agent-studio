import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { validateWorkflow, type WorkflowDSL } from '@studio/workflow-dsl';
import { ConfirmDialog } from '../components/composite/ConfirmDialog.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { WorkspaceLayout } from '../components/layout/WorkspaceLayout.tsx';
import { Monitor } from 'lucide-react';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '../components/ui/resizable.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '../components/ui/upstream/drawer.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { NodeConfigForm } from '../components/workflow/NodeConfigForm.tsx';
import { EdgeInspector } from '../features/studio/EdgeInspector.tsx';
import {
  addNodeCommand,
  connectEdgeCommand,
  deleteEdgeCommand,
  updateEdgeCommand,
  updateNodeCommand,
} from '../features/studio/graph-commands.ts';
import { NodePalette, type PaletteNodeType } from '../features/studio/NodePalette.tsx';
import { StudioTestConsole } from '../features/studio/StudioTestConsole.tsx';
import { StudioToolbar } from '../features/studio/StudioToolbar.tsx';
import { useRunSnapshot } from '../hooks/useRunStream.ts';
import { useViewportMode } from '../hooks/useViewportMode.ts';
import { studioApi } from '../lib/api.ts';
import { createNodeByType, getSourcePorts } from '../lib/dsl-utils.ts';
import {
  CanvasWorkspaceProvider,
  getFocusedNodeId,
  useCanvasWorkspace,
} from '../stores/runtime-store.ts';

export function StudioPage() {
  return (
    <CanvasWorkspaceProvider mode="design">
      <StudioPageInner />
    </CanvasWorkspaceProvider>
  );
}

function StudioPageInner() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const queryClient = useQueryClient();
  const viewportMode = useViewportMode();
  const isCompactViewport = viewportMode !== 'desktop';
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const selectedNodeId = useCanvasWorkspace((s) => getFocusedNodeId(s.focus));

  const [dsl, setDsl] = useState<WorkflowDSL | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<WorkflowDSL[]>([]);
  const [redoStack, setRedoStack] = useState<WorkflowDSL[]>([]);
  const lastCoalesceRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [activeTestRunId, setActiveTestRunId] = useState<string | null>(null);
  const [pendingDeleteDsl, setPendingDeleteDsl] = useState<WorkflowDSL | null>(null);
  const testRunSnapshot = useRunSnapshot(testOpen ? activeTestRunId : null);

  const wfQuery = useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => studioApi.getWorkflow(workflowId!),
    enabled: Boolean(workflowId),
  });

  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });
  const workflowsQuery = useQuery({
    queryKey: ['workflows', 'summary'],
    queryFn: () => studioApi.listWorkflows({ summary: true }),
  });

  useEffect(() => {
    if (wfQuery.data?.workflow && !dsl) {
      setDsl(wfQuery.data.workflow.draftDsl);
    }
  }, [wfQuery.data, dsl]);

  const commitDsl = useCallback(
    (next: WorkflowDSL, coalesceKey?: string) => {
      const now = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.ts < 350;

      if (dsl && !shouldCoalesce) {
        setUndoStack((prev) => [...prev.slice(-19), dsl]);
        setRedoStack([]);
      }
      lastCoalesceRef.current = coalesceKey
        ? { key: coalesceKey, ts: now }
        : { key: '', ts: 0 };
      setDsl(next);
    },
    [dsl],
  );

  const handleDslChangeFromCanvas = (next: WorkflowDSL) => {
    if (selectedEdgeId && !next.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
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

  const handleUndo = useCallback(() => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev || !dsl) return;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, dsl]);
    setDsl(prev);
  }, [dsl, undoStack]);

  const handleRedo = useCallback(() => {
    const next = redoStack[redoStack.length - 1];
    if (!next || !dsl) return;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, dsl]);
    setDsl(next);
  }, [dsl, redoStack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('.cm-editor')))
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const validation = useMemo(() => {
    if (!dsl) return null;
    // 资源引用校验上下文：Agent 目录与工作流清单加载完成后才注入，避免加载期间误报
    return validateWorkflow(dsl, {
      ...(agentsQuery.data ? { agentIds: agentsQuery.data.agents.map((a) => a.agentId) } : {}),
      ...(workflowsQuery.data
        ? { workflowIds: workflowsQuery.data.workflows.map((w) => w.id) }
        : {}),
    });
  }, [dsl, agentsQuery.data, workflowsQuery.data]);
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
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            data-testid="studio-mobile-readonly-banner"
            className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-xs text-[var(--muted-foreground)]"
          >
            <Monitor className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <span className="min-w-0 flex-1">
              移动端为优先查看与运行监控模式，完整工作流编排请使用桌面端。点击画布节点可查看配置摘要。
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <WorkflowCanvas
              dsl={dsl}
              snapshot={testRunSnapshot ?? null}
              mode="replay"
              compact
              invalidNodeIds={invalidNodeIds}
              onNodeSelect={() => setSelectedEdgeId(null)}
            />
          </div>
          <Drawer
            open={Boolean(selectedNodeId)}
            onOpenChange={(open) => {
              if (!open) setSelectedNodeId(null);
            }}
          >
            <DrawerContent className="pb-safe">
              {(() => {
                const node = dsl.nodes.find((n) => n.id === selectedNodeId);
                if (!node) return null;
                const boundAgentId =
                  node.type === 'agent' ? node.config.agentRef.workbenchAgentId : null;
                const boundAgentName = boundAgentId
                  ? (agentsQuery.data?.agents.find((a) => a.agentId === boundAgentId)?.name ??
                    boundAgentId)
                  : null;
                return (
                  <>
                    <DrawerHeader className="text-left">
                      <div className="flex items-center gap-2">
                        <DrawerTitle>{node.label}</DrawerTitle>
                        <Badge variant="outline">{node.type}</Badge>
                      </div>
                      <DrawerDescription className="font-mono text-xs">
                        节点 ID: {node.id}
                      </DrawerDescription>
                    </DrawerHeader>
                    <div className="space-y-2.5 px-4 pb-6 text-xs">
                      {boundAgentName && (
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/35 p-3">
                          <div className="text-[11px] text-[var(--muted-foreground)]">绑定 Agent</div>
                          <div className="mt-0.5 font-medium text-[var(--foreground)]">
                            {boundAgentName}
                          </div>
                        </div>
                      )}
                      {node.type === 'agent' &&
                        node.config.instructionTemplate?.kind === 'template' &&
                        node.config.instructionTemplate.template && (
                          <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/35 p-3">
                            <div className="text-[11px] text-[var(--muted-foreground)]">指令模板</div>
                            <p className="mt-1 whitespace-pre-wrap break-words text-[var(--foreground)]">
                              {node.config.instructionTemplate.template}
                            </p>
                          </div>
                        )}
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        如需修改节点参数、变量映射或拖拽连线，请在桌面端打开流程设计器。
                      </p>
                    </div>
                  </>
                );
              })()}
            </DrawerContent>
          </Drawer>
        </div>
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

        <ResizablePanel defaultSize={selectedNodeId || selectedEdgeId ? '52%' : '82%'} minSize="35%">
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
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="30%" minSize="22%" maxSize="45%">
              <NodeConfigForm
                className="workspace-pane-enter flex h-full w-full flex-col bg-[var(--card)]"
                dsl={dsl}
                agents={agentsQuery.data?.agents ?? []}
                workflows={workflowsQuery.data?.workflows ?? []}
                onUpdateNode={(nodeId, updater) => {
                  commitDsl(updateNodeCommand(dsl, nodeId, updater), `node:${nodeId}`);
                }}
                onUpdateDsl={(updater) => {
                  commitDsl(updater(dsl), 'dsl:update');
                }}
                onUpdateNodeLabel={(nodeId, label) => {
                  commitDsl(
                    updateNodeCommand(dsl, nodeId, (n) => ({ ...n, label })),
                    `label:${nodeId}`,
                  );
                }}
                onUpdateAgentBinding={(nodeId, agentId) => {
                  commitDsl(
                    updateNodeCommand(dsl, nodeId, (n) =>
                      n.type === 'agent'
                        ? {
                            ...n,
                            config: {
                              ...n.config,
                              agentRef: { ...n.config.agentRef, workbenchAgentId: agentId },
                            },
                          }
                        : n,
                    ),
                  );
                }}
                onUpdateSessionPolicy={(nodeId, sessionPolicy) => {
                  commitDsl(
                    updateNodeCommand(dsl, nodeId, (n) =>
                      n.type === 'agent' ? { ...n, config: { ...n.config, sessionPolicy } } : n,
                    ),
                  );
                }}
                onUpdateConditionConfig={(nodeId, config) => {
                  commitDsl(
                    updateNodeCommand(dsl, nodeId, (n) =>
                      n.type === 'condition' ? { ...n, config } : n,
                    ),
                  );
                }}
                onUpdateLoopMaxIterations={(nodeId, maxIterations) => {
                  commitDsl(
                    updateNodeCommand(dsl, nodeId, (n) =>
                      n.type === 'loop'
                        ? { ...n, config: { ...n.config, maxIterations } }
                        : n,
                    ),
                  );
                }}
                onUpdateNodeInstruction={(nodeId, templateText, refs) => {
                  commitDsl(
                    updateNodeCommand(dsl, nodeId, (n) =>
                      n.type === 'agent'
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
                    `instruction:${nodeId}`,
                  );
                }}
                onAddEdge={(sourceId, targetId, sourcePort, label) => {
                  const res = connectEdgeCommand(dsl, {
                    source: sourceId,
                    target: targetId,
                    sourcePort,
                    label,
                  });
                  if (res.ok) {
                    commitDsl(res.nextDsl);
                  } else {
                    toast.error(res.reason);
                  }
                }}
              />
            </ResizablePanel>
          </>
        )}

        {!selectedNodeId && selectedEdgeId && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="26%" minSize="20%" maxSize="40%" className="workspace-pane-enter">
              <EdgeInspector
                dsl={dsl}
                edgeId={selectedEdgeId}
                onUpdateEdge={(edgeId, patch) => {
                  commitDsl(
                    updateEdgeCommand(dsl, edgeId, patch),
                    patch.label !== undefined ? `edge-label:${edgeId}` : undefined,
                  );
                }}
                onDeleteEdge={(edgeId) => {
                  commitDsl(deleteEdgeCommand(dsl, edgeId));
                  setSelectedEdgeId(null);
                }}
                onClose={() => setSelectedEdgeId(null)}
              />
            </ResizablePanel>
          </>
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
