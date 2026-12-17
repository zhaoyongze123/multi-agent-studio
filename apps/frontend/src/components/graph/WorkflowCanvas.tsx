import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { LayoutGrid, Trash2 } from 'lucide-react';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { Button } from '../ui/button.tsx';
import { WorkflowEdge, type StudioFlowEdge } from './WorkflowEdge.tsx';
import { WorkflowNodeCard, type StudioFlowNode } from './WorkflowNodeCard.tsx';

const nodeTypes = { studioNode: WorkflowNodeCard };
const edgeTypes = { studioEdge: WorkflowEdge };

const elk = new ELK();

interface WorkflowCanvasProps {
  dsl: WorkflowDSL;
  invalidNodeIds?: Set<string>;
  onDslChange?: (nextDsl: WorkflowDSL) => void;
  compact?: boolean;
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
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  layoutVersion: number;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    const timer = setTimeout(() => {
      void fitView({ padding: 0.14, duration: 150 });
    }, 30);
    return () => clearTimeout(timer);
  }, [fitView, layoutVersion]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      void fitView({ padding: 0.14, duration: 120 });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, fitView]);

  return null;
}

export function WorkflowCanvas({
  dsl,
  invalidNodeIds,
  onDslChange,
  compact = false,
  onNodeSelect,
  onNodeDoubleClick,
  onEdgeSelect,
}: WorkflowCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mode = useRuntimeStore((s) => s.mode);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const isDesign = mode === 'design';
  const [compactPositions, setCompactPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [elkEdgePaths, setElkEdgePaths] = useState<
    Record<string, Array<{ x: number; y: number }>>
  >({});
  const [layoutVersion, setLayoutVersion] = useState(0);

  useEffect(() => {
    if (!compact) return;
    let cancelled = false;
    void elk
      .layout({
        id: 'compact-root',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'DOWN',
          'elk.edgeRouting': 'ORTHOGONAL',
          'elk.spacing.nodeNode': '40',
          'elk.layered.spacing.nodeNodeBetweenLayers': '52',
        },
        children: dsl.nodes.map((n) => ({ id: n.id, width: 196, height: 72 })),
        edges: dsl.edges.map((e) => ({
          id: e.id,
          sources: [e.source],
          targets: [e.target],
        })),
      })
      .then((graph) => {
        if (cancelled) return;
        const next: Record<string, { x: number; y: number }> = {};
        for (const child of graph.children ?? []) {
          if (child.x !== undefined && child.y !== undefined) {
            next[child.id] = { x: Math.round(child.x), y: Math.round(child.y) };
          }
        }
        const nextEdges: Record<string, Array<{ x: number; y: number }>> = {};
        for (const edge of graph.edges ?? []) {
          const extEdge = edge as {
            id: string;
            sections?: Array<{
              startPoint: { x: number; y: number };
              bendPoints?: Array<{ x: number; y: number }>;
              endPoint: { x: number; y: number };
            }>;
          };
          const section = extEdge.sections?.[0];
          if (section) {
            nextEdges[extEdge.id] = [
              section.startPoint,
              ...(section.bendPoints ?? []),
              section.endPoint,
            ];
          }
        }
        setCompactPositions(next);
        setElkEdgePaths(nextEdges);
        setLayoutVersion((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [compact, dsl]);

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
        },
      })),
    [compact, compactPositions, dsl, invalidNodeIds],
  );

  const initialEdges = useMemo<StudioFlowEdge[]>(
    () =>
      dsl.edges.map((e) => ({
        id: e.id,
        type: 'studioEdge',
        source: e.source,
        target: e.target,
        sourceHandle: e.sourcePort ?? undefined,
        targetHandle: e.targetPort ?? undefined,
        data: {
          label: e.label,
          isRework: e.isRework,
          elkPoints: compact ? elkEdgePaths[e.id] : undefined,
        },
      })),
    [compact, dsl, elkEdgePaths],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<StudioFlowNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<StudioFlowEdge>(initialEdges);

  useEffect(() => {
    setNodes(initialNodes);
  }, [initialNodes, setNodes]);

  useEffect(() => {
    setEdges(initialEdges);
  }, [initialEdges, setEdges]);

  const handleNodeDragStop = useCallback(() => {
    if (!isDesign || !onDslChange) return;
    const nextLayout = { ...dsl.layout };
    for (const n of nodes) {
      nextLayout[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
    }
    onDslChange({ ...dsl, layout: nextLayout });
  }, [dsl, isDesign, nodes, onDslChange]);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!isDesign || !connection.source || !connection.target) return;
      const newEdgeId = `e_${Date.now().toString(36)}`;
      const sourcePort = connection.sourceHandle ?? undefined;
      const targetPort = connection.targetHandle ?? undefined;
      const sourceNode = dsl.nodes.find((n) => n.id === connection.source);
      const branchLabel =
        sourceNode?.type === 'condition' && sourcePort
          ? (sourceNode.config.branches.find((b) => b.id === sourcePort)?.label ??
            (sourcePort === sourceNode.config.defaultBranchId ? '默认分支' : undefined))
          : undefined;

      const newEdge: StudioFlowEdge = {
        id: newEdgeId,
        type: 'studioEdge',
        source: connection.source,
        target: connection.target,
        sourceHandle: sourcePort,
        targetHandle: targetPort,
        data: { label: branchLabel },
      };
      setEdges((eds) => addEdge(newEdge, eds));
      onDslChange?.({
        ...dsl,
        edges: [
          ...dsl.edges,
          {
            id: newEdgeId,
            source: connection.source,
            target: connection.target,
            ...(sourcePort ? { sourcePort } : {}),
            ...(targetPort ? { targetPort } : {}),
            ...(branchLabel ? { label: branchLabel } : {}),
          },
        ],
      });
    },
    [dsl, isDesign, onDslChange, setEdges],
  );

  const handleDeleteSelectedNode = useCallback(() => {
    if (!isDesign || !selectedNodeId || !onDslChange) return;
    const target = dsl.nodes.find((n) => n.id === selectedNodeId);
    if (!target || target.type === 'start') return;

    const nextLayout = { ...dsl.layout };
    delete nextLayout[selectedNodeId];
    onDslChange({
      ...dsl,
      nodes: dsl.nodes.filter((n) => n.id !== selectedNodeId),
      edges: dsl.edges.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId),
      layout: nextLayout,
    });
    setSelectedNodeId(null);
  }, [dsl, isDesign, onDslChange, selectedNodeId, setSelectedNodeId]);

  const handleAutoLayout = useCallback(async () => {
    const graph = await elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.spacing.nodeNode': '64',
        'elk.layered.spacing.nodeNodeBetweenLayers': '96',
      },
      children: nodes.map((n) => ({ id: n.id, width: 228, height: 96 })),
      edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
    });

    const nextLayout = { ...dsl.layout };
    for (const child of graph.children ?? []) {
      if (child.x !== undefined && child.y !== undefined) {
        nextLayout[child.id] = { x: Math.round(child.x), y: Math.round(child.y) };
      }
    }
    onDslChange?.({ ...dsl, layout: nextLayout });
  }, [dsl, edges, nodes, onDslChange]);

  const selectedIsRemovable =
    isDesign &&
    selectedNodeId !== null &&
    dsl.nodes.find((n) => n.id === selectedNodeId)?.type !== 'start';

  return (
    <div ref={containerRef} className="relative h-full w-full bg-[var(--background)]">
      {isDesign && !compact && (
        <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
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
            onClick={handleAutoLayout}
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
        onNodesChange={onNodesChange}
        onEdgesChange={isDesign ? onEdgesChange : undefined}
        onNodeDragStop={handleNodeDragStop}
        onConnect={onConnect}
        nodesDraggable={isDesign}
        nodesConnectable={isDesign}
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
          <CompactAutoFit containerRef={containerRef} layoutVersion={layoutVersion} />
        )}
      </ReactFlow>
    </div>
  );
}
