import { useCallback, useEffect, useMemo } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { LayoutGrid } from 'lucide-react';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { WorkflowEdge, type StudioFlowEdge } from './WorkflowEdge.tsx';
import { WorkflowNodeCard, type StudioFlowNode } from './WorkflowNodeCard.tsx';

const nodeTypes = { studioNode: WorkflowNodeCard };
const edgeTypes = { studioEdge: WorkflowEdge };

const elk = new ELK();

interface WorkflowCanvasProps {
  dsl: WorkflowDSL;
  invalidNodeIds?: Set<string>;
  onDslChange?: (nextDsl: WorkflowDSL) => void;
}

export function WorkflowCanvas({ dsl, invalidNodeIds, onDslChange }: WorkflowCanvasProps) {
  const mode = useRuntimeStore((s) => s.mode);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const isDesign = mode === 'design';

  const initialNodes = useMemo<StudioFlowNode[]>(
    () =>
      dsl.nodes.map((n, index) => ({
        id: n.id,
        type: 'studioNode',
        position: dsl.layout[n.id] ?? { x: index * 260, y: 180 },
        data: {
          dslNode: n,
          hasValidationError: invalidNodeIds?.has(n.id) ?? false,
        },
      })),
    [dsl, invalidNodeIds],
  );

  const initialEdges = useMemo<StudioFlowEdge[]>(
    () =>
      dsl.edges.map((e) => ({
        id: e.id,
        type: 'studioEdge',
        source: e.source,
        target: e.target,
        data: {
          label: e.label,
          isRework: e.isRework,
        },
      })),
    [dsl],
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
      const newEdge: StudioFlowEdge = {
        id: `e_${Date.now()}`,
        type: 'studioEdge',
        source: connection.source,
        target: connection.target,
        data: {},
      };
      setEdges((eds) => addEdge(newEdge, eds));
      onDslChange?.({
        ...dsl,
        edges: [
          ...dsl.edges,
          { id: newEdge.id, source: connection.source, target: connection.target },
        ],
      });
    },
    [dsl, isDesign, onDslChange],
  );

  const handleAutoLayout = useCallback(async () => {
    const graph = await elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.spacing.nodeNode': '60',
        'elk.layered.spacing.nodeNodeBetweenLayers': '90',
      },
      children: nodes.map((n) => ({ id: n.id, width: 220, height: 90 })),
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

  return (
    <div className="relative h-full w-full bg-[var(--background)]">
      {isDesign && (
        <button
          type="button"
          onClick={handleAutoLayout}
          className="absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium shadow-xs hover:bg-[var(--muted)]"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          ELK 自动布局
        </button>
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
        onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
        onPaneClick={() => setSelectedNodeId(null)}
        fitView
        fitViewOptions={{ padding: 0.2 }}
      >
        <Background gap={20} size={1} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}
