import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from '@xyflow/react';
import { Copy, LayoutGrid, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioApi } from '../../lib/api.ts';
import {
  selectCanvasEdgeVM,
  selectCanvasNodeVM,
} from '../../features/runtime/view-models.ts';
import {
  connectEdgeCommand,
  deleteElementsCommand,
  deleteNodeCommand,
  duplicateNodeCommand,
  moveNodesCommand,
  reconnectEdgeCommand,
} from '../../features/studio/graph-commands.ts';
import {
  getFocusedNodeId,
  useCanvasWorkspace,
  type CanvasMode,
} from '../../stores/runtime-store.ts';
import type { PaletteNodeType } from '../../features/studio/NodePalette.tsx';
import { Button } from '../ui/button.tsx';
import { computeElkLayout, type NodeDimension } from './elk-layout.ts';
import { WorkflowEdge, type StudioFlowEdge } from './WorkflowEdge.tsx';
import { WorkflowNodeCard, type StudioFlowNode } from './WorkflowNodeCard.tsx';

const nodeTypes = { studioNode: WorkflowNodeCard };
const edgeTypes = { studioEdge: WorkflowEdge };

interface WorkflowCanvasProps {
  dsl: WorkflowDSL;
  snapshot?: RunSnapshot | null;
  mode?: CanvasMode;
  invalidNodeIds?: Set<string>;
  onDslChange?: (nextDsl: WorkflowDSL) => void;
  compact?: boolean;
  onNodeSelect?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onEdgeSelect?: (edgeId: string) => void;
  onQuickAddNext?: (sourceNodeId: string, nextType: PaletteNodeType) => void;
}

function FocusViewportController({
  containerRef,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { fitView } = useReactFlow();
  const focus = useCanvasWorkspace((s) => s.focus);

  useEffect(() => {
    if (!focus) return;
    const targetNodeId =
      focus.target.kind === 'node'
        ? focus.target.id
        : focus.target.kind === 'activity'
          ? focus.target.nodeId
          : undefined;
    if (!targetNodeId) return;
    const timer = setTimeout(() => {
      const el = containerRef.current;
      if (!el || el.clientWidth < 60 || el.clientHeight < 60) return;
      void fitView({
        nodes: [{ id: targetNodeId }],
        duration: 250,
        padding: 0.7,
        maxZoom: 1.15,
      });
    }, 40);
    return () => clearTimeout(timer);
  }, [containerRef, focus, fitView]);

  return null;
}

function CompactAutoFit({
  containerRef,
  layoutVersion,
  measuredKey,
  userInteractedRef,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  layoutVersion: number;
  measuredKey: string;
  userInteractedRef: React.RefObject<boolean>;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (userInteractedRef.current) return;
    const timer = setTimeout(() => {
      const el = containerRef.current;
      if (userInteractedRef.current || !el || el.clientWidth < 60 || el.clientHeight < 60) return;
      void fitView({ padding: 0.18, minZoom: 0.35, duration: 150 });
    }, 45);
    return () => clearTimeout(timer);
  }, [containerRef, fitView, layoutVersion, measuredKey, userInteractedRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver(() => {
      if (userInteractedRef.current) return;
      if (timer) clearTimeout(timer);
      if (el.clientWidth < 60 || el.clientHeight < 60) return;
      timer = setTimeout(() => {
        if (!userInteractedRef.current && el.clientWidth >= 60 && el.clientHeight >= 60) {
          void fitView({ padding: 0.18, minZoom: 0.35, duration: 120 });
        }
      }, 80);
    });
    observer.observe(el);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [containerRef, fitView, userInteractedRef]);

  return null;
}

export function WorkflowCanvas({
  dsl,
  snapshot = null,
  mode: modeProp,
  invalidNodeIds,
  onDslChange,
  compact = false,
  onNodeSelect,
  onNodeDoubleClick,
  onEdgeSelect,
  onQuickAddNext,
}: WorkflowCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const userInteractedRef = useRef(false);
  const workspaceMode = useCanvasWorkspace((s) => s.mode);
  const focus = useCanvasWorkspace((s) => s.focus);
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const effectiveMode: CanvasMode = modeProp ?? workspaceMode;
  const selectedNodeId = getFocusedNodeId(focus);
  const isDesign = effectiveMode === 'design';

  const [compactPositions, setCompactPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [elkEdgePaths, setElkEdgePaths] = useState<Record<string, Array<{ x: number; y: number }>>>(
    {},
  );
  const [elkLabelPositions, setElkLabelPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [layoutVersion, setLayoutVersion] = useState(0);
  const preserveRoutesOnceRef = useRef(false);
  const measuredDimensionsRef = useRef<Record<string, NodeDimension>>({});
  const [measuredKey, setMeasuredKey] = useState('');
  const [containerReady, setContainerReady] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateReady = () => {
      const ready = el.clientWidth >= 60 && el.clientHeight >= 60;
      setContainerReady((prev) => (prev === ready ? prev : ready));
    };
    updateReady();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateReady);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const topologyKey = useMemo(() => {
    const nodeSig = dsl.nodes
      .map((n) => {
        const branches =
          n.type === 'condition'
            ? `${n.config.branches.map((b) => b.id).join('+')}+${n.config.defaultBranchId}`
            : n.type === 'parallel'
              ? n.config.branches.join('+')
              : '';
        return `${n.id}:${n.label}:${branches}`;
      })
      .join(',');
    const edgeSig = dsl.edges
      .map(
        (e) =>
          `${e.id}:${e.source}->${e.target}:${e.sourcePort ?? ''}:${e.targetPort ?? ''}:${e.label?.length ?? 0}`,
      )
      .join(',');
    return `${dsl.workflowId}|${nodeSig}|${edgeSig}|${measuredKey}`;
  }, [dsl.workflowId, dsl.nodes, dsl.edges, measuredKey]);

  useEffect(() => {
    if (!compact) return;
    let cancelled = false;
    void computeElkLayout(dsl, {
      direction: 'DOWN',
      compact: true,
      measuredDimensions: measuredDimensionsRef.current,
    })
      .then((res) => {
        if (cancelled) return;
        setCompactPositions(res.nodePositions);
        setElkEdgePaths(res.edgeRoutes);
        setElkLabelPositions(res.edgeLabelPositions);
        setLayoutVersion((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [compact, topologyKey]);

  useEffect(() => {
    if (compact || !isDesign) return;
    if (preserveRoutesOnceRef.current) {
      preserveRoutesOnceRef.current = false;
      return;
    }
    setElkEdgePaths({});
    setElkLabelPositions({});
  }, [compact, dsl, isDesign]);

  const agentsQuery = useQuery({
    queryKey: ['agents'],
    queryFn: () => studioApi.listAgents(),
    staleTime: 5 * 60_000,
  });
  const agentAvatarMap = useMemo(
    () => new Map((agentsQuery.data?.agents ?? []).map((a) => [a.agentId, a.avatar ?? null])),
    [agentsQuery.data?.agents],
  );

  const initialNodes = useMemo<StudioFlowNode[]>(
    () =>
      dsl.nodes.map((n, index) => {
        const agentId =
          n.type === 'agent'
            ? n.config.agentRef.workbenchAgentId
            : n.type === 'supervisor'
              ? n.config.supervisorAgentRef.workbenchAgentId
              : undefined;
        const historicalAvatar =
          snapshot?.actorSnapshots?.[n.id]?.avatar ??
          (agentId ? snapshot?.actorSnapshots?.[agentId]?.avatar : undefined);
        const resolvedAvatar =
          historicalAvatar !== undefined
            ? historicalAvatar
            : agentId
              ? (agentAvatarMap.get(agentId) ?? null)
              : null;

        return {
          id: n.id,
          type: 'studioNode',
          position: compact
            ? (compactPositions[n.id] ?? { x: 40, y: index * 130 })
            : (dsl.layout[n.id] ?? { x: index * 260, y: 180 }),
          data: {
            dslNode: n,
            agentAvatar: resolvedAvatar,
            hasValidationError: invalidNodeIds?.has(n.id) ?? false,
            layoutDirection: compact ? 'TB' : 'LR',
            compact,
            onQuickAddNext,
            runtimeVM: selectCanvasNodeVM({
              dslNode: n,
              snapshot,
              mode: effectiveMode,
              focus,
            }),
          },
        };
      }),
    [
      agentAvatarMap,
      compact,
      compactPositions,
      dsl,
      effectiveMode,
      focus,
      invalidNodeIds,
      onQuickAddNext,
      snapshot,
    ],
  );

  const initialEdges = useMemo<StudioFlowEdge[]>(
    () =>
      dsl.edges.map((e) => {
        const runtimeVM = selectCanvasEdgeVM({
          edgeId: e.id,
          snapshot,
          mode: effectiveMode,
          focus,
        });
        return {
          id: e.id,
          type: 'studioEdge',
          source: e.source,
          target: e.target,
          sourceHandle: e.sourcePort ?? undefined,
          targetHandle: e.targetPort ?? undefined,
          animated: runtimeVM.isActive,
          data: {
            label: e.label,
            isRework: e.isRework,
            elkPoints: elkEdgePaths[e.id],
            labelPosition: elkLabelPositions[e.id],
            runtimeVM,
          },
        };
      }),
    [dsl.edges, effectiveMode, elkEdgePaths, elkLabelPositions, focus, snapshot],
  );

  const [nodes, setNodes, rawOnNodesChange] = useNodesState<StudioFlowNode>(initialNodes);
  const [edges, setEdges, rawOnEdgesChange] = useEdgesState<StudioFlowEdge>(initialEdges);

  useEffect(() => {
    setNodes(initialNodes);
  }, [initialNodes, setNodes]);

  useEffect(() => {
    setEdges(initialEdges);
  }, [initialEdges, setEdges]);

  useEffect(() => {
    if (!compact) return;
    const nextDims: Record<string, NodeDimension> = {};
    const parts: string[] = [];
    for (const n of nodes) {
      if (n.measured?.width && n.measured?.height) {
        const w = Math.round(n.measured.width);
        const h = Math.round(n.measured.height);
        nextDims[n.id] = { width: w, height: h };
        parts.push(`${n.id}:${w}x${h}`);
      }
    }
    const nextKey = parts.join(',');
    if (nextKey && nextKey !== measuredKey) {
      measuredDimensionsRef.current = nextDims;
      setMeasuredKey(nextKey);
    }
  }, [compact, measuredKey, nodes]);

  const handleAtomicDelete = useCallback(
    ({
      nodes: deletedNodes,
      edges: deletedEdges,
    }: {
      nodes: StudioFlowNode[];
      edges: StudioFlowEdge[];
    }) => {
      if (!isDesign || !onDslChange) return;
      if (deletedNodes.length === 0 && deletedEdges.length === 0) return;
      const res = deleteElementsCommand(
        dsl,
        deletedNodes.map((n) => n.id),
        deletedEdges.map((e) => e.id),
      );
      if (res.nextDsl !== dsl) {
        onDslChange(res.nextDsl);
        if (res.impactedReferenceNodeIds.length > 0) {
          toast.warning(
            `已清理被删除节点的连线，请注意下游节点（${res.impactedReferenceNodeIds.join('、')}）可能存在失效变量引用`,
          );
        }
      }
    },
    [dsl, isDesign, onDslChange],
  );

  const handleNodeDragStop = useCallback(() => {
    if (!isDesign || !onDslChange) return;
    const positions: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) {
      positions[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
    }
    setElkEdgePaths({});
    setElkLabelPositions({});
    onDslChange(moveNodesCommand(dsl, positions));
  }, [dsl, isDesign, nodes, onDslChange]);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!isDesign || !connection.source || !connection.target) return;
      const result = connectEdgeCommand(dsl, {
        source: connection.source,
        target: connection.target,
        sourcePort: connection.sourceHandle ?? undefined,
        targetPort: connection.targetHandle ?? undefined,
      });
      if (!result.ok) {
        toast.error(result.reason);
        return;
      }
      setElkEdgePaths({});
      setElkLabelPositions({});
      onDslChange?.(result.nextDsl);
    },
    [dsl, isDesign, onDslChange],
  );

  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      if (!isDesign || !newConnection.source || !newConnection.target) return;
      const result = reconnectEdgeCommand(dsl, oldEdge.id, {
        source: newConnection.source,
        target: newConnection.target,
        sourcePort: newConnection.sourceHandle ?? undefined,
        targetPort: newConnection.targetHandle ?? undefined,
      });
      if (!result.ok) {
        toast.error(result.reason);
        return;
      }
      setElkEdgePaths({});
      setElkLabelPositions({});
      onDslChange?.(result.nextDsl);
    },
    [dsl, isDesign, onDslChange],
  );

  const handleDeleteSelectedNode = useCallback(() => {
    if (!isDesign || !selectedNodeId || !onDslChange) return;
    const res = deleteNodeCommand(dsl, selectedNodeId);
    if (!res.removedNode) return;
    onDslChange(res.nextDsl);
    setSelectedNodeId(null);
  }, [dsl, isDesign, onDslChange, selectedNodeId, setSelectedNodeId]);

  const handleDuplicateSelectedNode = useCallback(() => {
    if (!isDesign || !selectedNodeId || !onDslChange) return;
    const res = duplicateNodeCommand(dsl, selectedNodeId);
    if (!res) return;
    onDslChange(res.nextDsl);
    setSelectedNodeId(res.duplicatedNodeId);
    onNodeSelect?.(res.duplicatedNodeId);
  }, [dsl, isDesign, onDslChange, onNodeSelect, selectedNodeId, setSelectedNodeId]);

  const handleAutoLayout = useCallback(async () => {
    const measuredDimensions: Record<string, NodeDimension> = {};
    for (const n of nodes) {
      if (n.measured?.width && n.measured?.height) {
        measuredDimensions[n.id] = {
          width: n.measured.width,
          height: n.measured.height,
        };
        continue;
      }
      // 节点尚未回填 measured 时回退读取 DOM 实际尺寸，避免用估算尺寸布局导致真实节点重叠
      const el = containerRef.current?.querySelector<HTMLElement>(
        `[data-testid="workflow-node-${n.id}"]`,
      );
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
        measuredDimensions[n.id] = { width: el.offsetWidth, height: el.offsetHeight };
      }
    }
    const res = await computeElkLayout(dsl, {
      direction: 'RIGHT',
      compact: false,
      measuredDimensions,
    });
    preserveRoutesOnceRef.current = true;
    setElkEdgePaths(res.edgeRoutes);
    setElkLabelPositions(res.edgeLabelPositions);
    onDslChange?.(moveNodesCommand(dsl, res.nodePositions));
  }, [dsl, nodes, onDslChange]);

  const selectedNode = selectedNodeId ? dsl.nodes.find((n) => n.id === selectedNodeId) : undefined;
  const selectedIsRemovable =
    isDesign && selectedNode !== undefined && selectedNode.type !== 'start';
  const selectedIsDuplicable =
    isDesign &&
    selectedNode !== undefined &&
    selectedNode.type !== 'start' &&
    selectedNode.type !== 'end';

  return (
    <div ref={containerRef} className="relative h-full w-full bg-[var(--background)]">
      {isDesign && !compact && (
        <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
          {selectedIsDuplicable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="duplicate-node-btn"
              onClick={handleDuplicateSelectedNode}
            >
              <Copy className="h-3.5 w-3.5" />
              复制节点
            </Button>
          )}
          {selectedIsRemovable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="delete-node-btn"
              onClick={handleDeleteSelectedNode}
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
              删除节点
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="auto-layout-btn"
            onClick={() => void handleAutoLayout()}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            ELK 自动布局
          </Button>
        </div>
      )}
      {containerReady ? (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={rawOnNodesChange}
          onEdgesChange={isDesign ? rawOnEdgesChange : undefined}
          onDelete={isDesign ? handleAtomicDelete : undefined}
          onNodeDragStop={handleNodeDragStop}
          onConnect={onConnect}
          onReconnect={isDesign ? onReconnect : undefined}
          edgesReconnectable={isDesign}
          nodesDraggable={isDesign}
          nodesConnectable={isDesign}
          onMoveStart={(_ev, _viewport) => {
            if (_ev) userInteractedRef.current = true;
          }}
          onNodeClick={(_e, node) => {
            setSelectedNodeId(node.id, snapshot?.runId);
            onNodeSelect?.(node.id);
          }}
          onNodeDoubleClick={(_e, node) => {
            onNodeDoubleClick?.(node.id);
          }}
          onEdgeClick={(_e, edge) => {
            onEdgeSelect?.(edge.id);
          }}
          onPaneClick={() => setSelectedNodeId(null)}
          proOptions={{ hideAttribution: true }}
          minZoom={0.35}
          maxZoom={1.5}
          fitView
          fitViewOptions={{ padding: compact ? 0.18 : 0.2, minZoom: 0.35 }}
        >
          <Background gap={20} size={1} />
          <Controls showInteractive={!compact} />
          {!compact && <MiniMap pannable zoomable />}
          <FocusViewportController containerRef={containerRef} />
          {compact && (
            <CompactAutoFit
              containerRef={containerRef}
              layoutVersion={layoutVersion}
              measuredKey={measuredKey}
              userInteractedRef={userInteractedRef}
            />
          )}
        </ReactFlow>
      ) : null}
    </div>
  );
}
