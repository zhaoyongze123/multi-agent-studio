import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  connectEdgeCommand,
  deleteElementsCommand,
  deleteNodeCommand,
  duplicateNodeCommand,
  moveNodesCommand,
  reconnectEdgeCommand,
} from '../../features/studio/graph-commands.ts';
import { useRuntimeStore, type CanvasMode } from '../../stores/runtime-store.ts';
import { Button } from '../ui/button.tsx';
import { computeElkLayout, type NodeDimension } from './elk-layout.ts';
import { WorkflowEdge, type StudioFlowEdge } from './WorkflowEdge.tsx';
import { WorkflowNodeCard, type StudioFlowNode } from './WorkflowNodeCard.tsx';

const nodeTypes = { studioNode: WorkflowNodeCard };
const edgeTypes = { studioEdge: WorkflowEdge };

interface WorkflowCanvasProps {
  dsl: WorkflowDSL;
  invalidNodeIds?: Set<string>;
  onDslChange?: (nextDsl: WorkflowDSL) => void;
  compact?: boolean;
  snapshotOverride?: RunSnapshot | null;
  onNodeSelect?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onEdgeSelect?: (edgeId: string) => void;
}

function FocusViewportController() {
  const { fitView } = useReactFlow();
  const focus = useRuntimeStore((s) => s.focus);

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
      void fitView({
        nodes: [{ id: targetNodeId }],
        duration: 250,
        padding: 0.7,
        maxZoom: 1.15,
      });
    }, 40);
    return () => clearTimeout(timer);
  }, [focus, fitView]);

  return null;
}

function CompactAutoFit({
  containerRef,
  layoutVersion,
  userInteractedRef,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  layoutVersion: number;
  userInteractedRef: React.RefObject<boolean>;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (userInteractedRef.current) return;
    const timer = setTimeout(() => {
      if (!userInteractedRef.current) {
        void fitView({ padding: 0.14, duration: 150 });
      }
    }, 30);
    return () => clearTimeout(timer);
  }, [fitView, layoutVersion, userInteractedRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!userInteractedRef.current) {
        void fitView({ padding: 0.14, duration: 120 });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, fitView, userInteractedRef]);

  return null;
}

export function WorkflowCanvas({
  dsl,
  invalidNodeIds,
  onDslChange,
  compact = false,
  snapshotOverride,
  onNodeSelect,
  onNodeDoubleClick,
  onEdgeSelect,
}: WorkflowCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const userInteractedRef = useRef(false);
  const mode = useRuntimeStore((s) => s.mode);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const snapshotEdges = useRuntimeStore((s) => s.snapshot?.edges);
  const isDesign = mode === 'design';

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

  // Compute unified ELK layout in compact mode using real measured dimensions whenever topology or node dimensions change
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

  // Invalidate stale ELK edge routes when DSL mutates in design mode (undo/redo, config changes, etc.)
  useEffect(() => {
    if (compact || !isDesign) return;
    if (preserveRoutesOnceRef.current) {
      preserveRoutesOnceRef.current = false;
      return;
    }
    setElkEdgePaths({});
    setElkLabelPositions({});
  }, [compact, dsl, isDesign]);

  const initialNodes = useMemo<StudioFlowNode[]>(
    () =>
      dsl.nodes.map((n, index) => ({
        id: n.id,
        type: 'studioNode',
        position: compact
          ? (compactPositions[n.id] ?? { x: 40, y: index * 130 })
          : (dsl.layout[n.id] ?? { x: index * 260, y: 180 }),
        data: {
          dslNode: n,
          hasValidationError: invalidNodeIds?.has(n.id) ?? false,
          layoutDirection: compact ? 'TB' : 'LR',
          compact,
          ...(snapshotOverride !== undefined
            ? {
                hasRuntimeOverride: true,
                overrideRunId: snapshotOverride?.runId ?? null,
                runtimeOverride: snapshotOverride?.nodes[n.id],
              }
            : {}),
        },
      })),
    [compact, compactPositions, dsl, invalidNodeIds, snapshotOverride],
  );

  const initialEdges = useMemo<StudioFlowEdge[]>(() => {
    const effectiveMode: CanvasMode =
      snapshotOverride !== undefined ? (snapshotOverride?.runId ? 'replay' : 'design') : mode;
    const edgeStates = snapshotOverride !== undefined ? snapshotOverride?.edges : snapshotEdges;
    return dsl.edges.map((e) => ({
      id: e.id,
      type: 'studioEdge',
      source: e.source,
      target: e.target,
      sourceHandle: e.sourcePort ?? undefined,
      targetHandle: e.targetPort ?? undefined,
      animated: effectiveMode === 'live' && Boolean(edgeStates?.[e.id]?.active),
      data: {
        label: e.label,
        isRework: e.isRework,
        elkPoints: elkEdgePaths[e.id],
        labelPosition: elkLabelPositions[e.id],
        ...(snapshotOverride !== undefined
          ? {
              hasRuntimeOverride: true,
              overrideRunId: snapshotOverride?.runId ?? null,
              runtimeOverride: snapshotOverride?.edges[e.id],
            }
          : {}),
      },
    }));
  }, [dsl.edges, elkEdgePaths, elkLabelPositions, mode, snapshotEdges, snapshotOverride]);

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
          setSelectedNodeId(node.id);
          onNodeSelect?.(node.id);
        }}
        onNodeDoubleClick={(_e, node) => {
          onNodeDoubleClick?.(node.id);
        }}
        onEdgeClick={(_e, edge) => {
          onEdgeSelect?.(edge.id);
        }}
        onPaneClick={() => setSelectedNodeId(null)}
        fitView
        fitViewOptions={{ padding: compact ? 0.12 : 0.2 }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={!compact} />
        {!compact && <MiniMap pannable zoomable />}
        <FocusViewportController />
        {compact && (
          <CompactAutoFit
            containerRef={containerRef}
            layoutVersion={layoutVersion}
            userInteractedRef={userInteractedRef}
          />
        )}
      </ReactFlow>
    </div>
  );
}
