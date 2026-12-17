import type { WorkflowDSL, WorkflowEdge, WorkflowNode } from '@studio/workflow-dsl';

export interface ConnectEdgeInput {
  source: string;
  target: string;
  sourcePort?: string;
  targetPort?: string;
  label?: string;
}

export type ConnectEdgeResult =
  | { ok: true; nextDsl: WorkflowDSL; edge: WorkflowEdge }
  | { ok: false; reason: string };

export function addNodeCommand(
  dsl: WorkflowDSL,
  node: WorkflowNode,
  position?: { x: number; y: number },
): WorkflowDSL {
  return {
    ...dsl,
    nodes: [...dsl.nodes, node],
    layout: {
      ...dsl.layout,
      [node.id]: position ?? { x: 180 + dsl.nodes.length * 40, y: 180 },
    },
  };
}

export function updateNodeCommand(
  dsl: WorkflowDSL,
  nodeId: string,
  updater: (node: WorkflowNode) => WorkflowNode,
): WorkflowDSL {
  return {
    ...dsl,
    nodes: dsl.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
  };
}

export function moveNodesCommand(
  dsl: WorkflowDSL,
  positions: Record<string, { x: number; y: number }>,
): WorkflowDSL {
  return {
    ...dsl,
    layout: {
      ...dsl.layout,
      ...positions,
    },
  };
}

export function duplicateNodeCommand(
  dsl: WorkflowDSL,
  nodeId: string,
): { nextDsl: WorkflowDSL; duplicatedNodeId: string } | null {
  const target = dsl.nodes.find((n) => n.id === nodeId);
  if (!target || target.type === 'start' || target.type === 'end') return null;

  const duplicatedNodeId = `nd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const cloned = structuredClone(target);
  cloned.id = duplicatedNodeId;
  cloned.label = `${target.label} (副本)`;

  const pos = dsl.layout[nodeId] ?? { x: 200, y: 200 };
  return {
    duplicatedNodeId,
    nextDsl: addNodeCommand(dsl, cloned, { x: pos.x + 48, y: pos.y + 48 }),
  };
}

export function deleteNodeCommand(
  dsl: WorkflowDSL,
  nodeId: string,
): {
  nextDsl: WorkflowDSL;
  removedNode: WorkflowNode | null;
  impactedEdges: WorkflowEdge[];
} {
  const target = dsl.nodes.find((n) => n.id === nodeId) ?? null;
  if (!target || target.type === 'start') {
    return { nextDsl: dsl, removedNode: null, impactedEdges: [] };
  }
  const impactedEdges = dsl.edges.filter((e) => e.source === nodeId || e.target === nodeId);
  const nextLayout = { ...dsl.layout };
  delete nextLayout[nodeId];

  return {
    removedNode: target,
    impactedEdges,
    nextDsl: {
      ...dsl,
      nodes: dsl.nodes.filter((n) => n.id !== nodeId),
      edges: dsl.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
      layout: nextLayout,
    },
  };
}

export function connectEdgeCommand(
  dsl: WorkflowDSL,
  input: ConnectEdgeInput,
): ConnectEdgeResult {
  if (!input.source || !input.target) {
    return { ok: false, reason: '连线必须指定源节点与目标节点' };
  }
  if (input.source === input.target) {
    return { ok: false, reason: '禁止节点自连接' };
  }
  const sourceNode = dsl.nodes.find((n) => n.id === input.source);
  const targetNode = dsl.nodes.find((n) => n.id === input.target);
  if (!sourceNode || !targetNode) {
    return { ok: false, reason: '连线引用的节点不存在' };
  }
  if (sourceNode.type === 'end') {
    return { ok: false, reason: '结束节点不能作为连线起点' };
  }
  if (targetNode.type === 'start') {
    return { ok: false, reason: '开始节点不能作为连线终点' };
  }
  const duplicate = dsl.edges.some(
    (e) =>
      e.source === input.source &&
      e.target === input.target &&
      (e.sourcePort ?? '') === (input.sourcePort ?? ''),
  );
  if (duplicate) {
    return { ok: false, reason: '已存在相同起点、终点与端口的连线' };
  }

  const branchLabel =
    input.label ??
    (sourceNode.type === 'condition' && input.sourcePort
      ? (sourceNode.config.branches.find((b) => b.id === input.sourcePort)?.label ??
        (input.sourcePort === sourceNode.config.defaultBranchId ? '默认分支' : undefined))
      : undefined);

  const edge: WorkflowEdge = {
    id: `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    source: input.source,
    target: input.target,
    ...(input.sourcePort ? { sourcePort: input.sourcePort } : {}),
    ...(input.targetPort ? { targetPort: input.targetPort } : {}),
    ...(branchLabel ? { label: branchLabel } : {}),
  };

  return {
    ok: true,
    edge,
    nextDsl: {
      ...dsl,
      edges: [...dsl.edges, edge],
    },
  };
}

export function updateEdgeCommand(
  dsl: WorkflowDSL,
  edgeId: string,
  patch: Partial<Pick<WorkflowEdge, 'label' | 'isRework' | 'maxReworkCount' | 'sourcePort' | 'targetPort'>>,
): WorkflowDSL {
  return {
    ...dsl,
    edges: dsl.edges.map((e) => {
      if (e.id !== edgeId) return e;
      const next: WorkflowEdge = { ...e, ...patch };
      if (patch.label === '') delete next.label;
      if (!next.isRework) {
        delete next.isRework;
        delete next.maxReworkCount;
      }
      return next;
    }),
  };
}

export function reconnectEdgeCommand(
  dsl: WorkflowDSL,
  edgeId: string,
  input: ConnectEdgeInput,
): ConnectEdgeResult {
  const existing = dsl.edges.find((e) => e.id === edgeId);
  if (!existing) {
    return { ok: false, reason: '待重连的连线不存在' };
  }
  const withoutOld: WorkflowDSL = {
    ...dsl,
    edges: dsl.edges.filter((e) => e.id !== edgeId),
  };
  const check = connectEdgeCommand(withoutOld, input);
  if (!check.ok) return check;

  const updatedEdge: WorkflowEdge = {
    ...existing,
    source: input.source,
    target: input.target,
    ...(input.sourcePort ? { sourcePort: input.sourcePort } : {}),
    ...(input.targetPort ? { targetPort: input.targetPort } : {}),
  };
  if (!input.sourcePort) delete updatedEdge.sourcePort;
  if (!input.targetPort) delete updatedEdge.targetPort;

  return {
    ok: true,
    edge: updatedEdge,
    nextDsl: {
      ...dsl,
      edges: dsl.edges.map((e) => (e.id === edgeId ? updatedEdge : e)),
    },
  };
}

export function deleteEdgeCommand(dsl: WorkflowDSL, edgeId: string): WorkflowDSL {
  if (!dsl.edges.some((e) => e.id === edgeId)) return dsl;
  return {
    ...dsl,
    edges: dsl.edges.filter((e) => e.id !== edgeId),
  };
}

export interface NodeDeletionImpact {
  referencingNodeIds: string[];
  referencingEdges: WorkflowEdge[];
  hasDslOutputRefs: boolean;
  hasSupervisorRefs: boolean;
}

function collectRefSourceIds(val: unknown, out: Set<string>): void {
  if (!val || typeof val !== 'object') return;
  if (Array.isArray(val)) {
    for (const item of val) collectRefSourceIds(item, out);
    return;
  }
  const rec = val as Record<string, unknown>;
  if (rec.kind === 'ref' && rec.scope === 'node' && typeof rec.sourceId === 'string') {
    out.add(rec.sourceId);
    return;
  }
  for (const child of Object.values(rec)) {
    collectRefSourceIds(child, out);
  }
}

export function analyzeNodeDeletionImpact(
  dsl: WorkflowDSL,
  nodeId: string,
): NodeDeletionImpact {
  const referencingNodeIds: string[] = [];
  const hasSupervisorRefs = false;

  for (const node of dsl.nodes) {
    if (node.id === nodeId) continue;
    const refs = new Set<string>();
    if (node.type === 'agent') {
      collectRefSourceIds(node.config.inputBindings, refs);
      collectRefSourceIds(node.config.instructionTemplate, refs);
      collectRefSourceIds(node.config.artifactBindings, refs);
    } else if (node.type === 'supervisor') {
      collectRefSourceIds(node.config, refs);
    } else if (node.type === 'condition') {
      collectRefSourceIds(node.config.branches, refs);
      for (const b of node.config.branches) {
        if (b.condition.expression.includes(nodeId)) refs.add(nodeId);
      }
    } else if (node.type === 'end') {
      collectRefSourceIds(node.config.outputs, refs);
      collectRefSourceIds(node.config.deliverArtifacts, refs);
    }
    if (refs.has(nodeId)) {
      referencingNodeIds.push(node.id);
    }
  }

  const outRefs = new Set<string>();
  collectRefSourceIds(dsl.outputs, outRefs);

  return {
    referencingNodeIds,
    referencingEdges: dsl.edges.filter((e) => e.source === nodeId || e.target === nodeId),
    hasDslOutputRefs: outRefs.has(nodeId),
    hasSupervisorRefs,
  };
}

export function deleteElementsCommand(
  dsl: WorkflowDSL,
  nodeIds: string[],
  edgeIds: string[],
): {
  nextDsl: WorkflowDSL;
  removedNodeIds: string[];
  removedEdgeIds: string[];
  impactedReferenceNodeIds: string[];
} {
  const removableNodeIds = nodeIds.filter((id) => {
    const n = dsl.nodes.find((node) => node.id === id);
    return Boolean(n && n.type !== 'start');
  });
  const nodeIdSet = new Set(removableNodeIds);
  const explicitEdgeSet = new Set(edgeIds);

  if (nodeIdSet.size === 0 && explicitEdgeSet.size === 0) {
    return {
      nextDsl: dsl,
      removedNodeIds: [],
      removedEdgeIds: [],
      impactedReferenceNodeIds: [],
    };
  }

  const impactedRefs = new Set<string>();
  for (const nid of removableNodeIds) {
    for (const refId of analyzeNodeDeletionImpact(dsl, nid).referencingNodeIds) {
      if (!nodeIdSet.has(refId)) {
        impactedRefs.add(refId);
      }
    }
  }

  const nextLayout = { ...dsl.layout };
  for (const nid of removableNodeIds) {
    delete nextLayout[nid];
  }

  const nextNodes = dsl.nodes.filter((n) => !nodeIdSet.has(n.id));

  const removedEdgeIds: string[] = [];
  const nextEdges = dsl.edges.filter((e) => {
    const shouldRemove =
      explicitEdgeSet.has(e.id) || nodeIdSet.has(e.source) || nodeIdSet.has(e.target);
    if (shouldRemove) removedEdgeIds.push(e.id);
    return !shouldRemove;
  });

  return {
    removedNodeIds: removableNodeIds,
    removedEdgeIds,
    impactedReferenceNodeIds: Array.from(impactedRefs),
    nextDsl: {
      ...dsl,
      nodes: nextNodes,
      edges: nextEdges,
      layout: nextLayout,
    },
  };
}
