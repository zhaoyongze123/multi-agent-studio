import ELK from 'elkjs/lib/elk.bundled.js';
import type { WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';

const elk = new ELK();

export interface NodeDimension {
  width: number;
  height: number;
}

export interface ElkLayoutOptions {
  direction: 'RIGHT' | 'DOWN';
  compact?: boolean;
  measuredDimensions?: Record<string, NodeDimension>;
}

export interface ElkLayoutResult {
  nodePositions: Record<string, { x: number; y: number }>;
  edgeRoutes: Record<string, Array<{ x: number; y: number }>>;
  edgeLabelPositions: Record<string, { x: number; y: number }>;
}

function getFallbackDimensions(
  node: WorkflowNode,
  compact: boolean,
  direction: 'RIGHT' | 'DOWN',
): NodeDimension {
  const baseWidth = compact ? 196 : 228;
  let baseHeight = compact ? 72 : 96;
  const branchCount =
    node.type === 'condition'
      ? node.config.branches.length + 1
      : node.type === 'parallel'
        ? node.config.branches.length
        : 0;
  if (branchCount > 0 && direction === 'RIGHT') {
    baseHeight += branchCount * 22;
  } else if (branchCount > 0 && direction === 'DOWN') {
    baseHeight += 28;
  }
  return { width: baseWidth, height: baseHeight };
}

function getSourcePortIds(node: WorkflowNode): string[] {
  if (node.type === 'end') return [];
  if (node.type === 'condition') {
    return [
      ...node.config.branches.map((b) => b.id),
      node.config.defaultBranchId,
    ];
  }
  if (node.type === 'parallel') {
    return [...node.config.branches];
  }
  return ['__out__'];
}

export function getPortPosition(
  index: number,
  count: number,
  width: number,
  height: number,
  direction: 'RIGHT' | 'DOWN',
  kind: 'source' | 'target',
): { x: number; y: number } {
  const ratio = (index + 0.5) / Math.max(1, count);
  if (direction === 'DOWN') {
    return {
      x: Math.round(width * ratio),
      y: kind === 'target' ? 0 : Math.round(height),
    };
  }
  return {
    x: kind === 'target' ? 0 : Math.round(width),
    y: Math.round(height * ratio),
  };
}

/**
 * 统一 ELK 布局适配器（参照 React Flow ELK Multiple Handles 官方模式）：
 * - 同时服务管理端横向（RIGHT）与用户端纵向（DOWN）视图
 * - 消费 React Flow 实际测量节点尺寸，注册唯一 Port ID 与 FIXED_POS 精确几何坐标
 * - 输出节点坐标、正交边折点（sections）及标签坐标
 */
export async function computeElkLayout(
  dsl: WorkflowDSL,
  options: ElkLayoutOptions,
): Promise<ElkLayoutResult> {
  const { direction, compact = false, measuredDimensions } = options;
  const inSide = direction === 'DOWN' ? 'NORTH' : 'WEST';
  const outSide = direction === 'DOWN' ? 'SOUTH' : 'EAST';

  const children = dsl.nodes.map((node) => {
    const measured = measuredDimensions?.[node.id];
    const dims =
      measured && measured.width > 0 && measured.height > 0
        ? measured
        : getFallbackDimensions(node, compact, direction);
    const width = Math.round(dims.width);
    const height = Math.round(dims.height);

    const ports: Array<{
      id: string;
      x: number;
      y: number;
      layoutOptions: Record<string, string>;
    }> = [];

    if (node.type !== 'start') {
      const pos = getPortPosition(0, 1, width, height, direction, 'target');
      ports.push({
        id: `${node.id}:__in__`,
        x: pos.x,
        y: pos.y,
        layoutOptions: { 'elk.port.side': inSide },
      });
    }

    const outPorts = getSourcePortIds(node);
    outPorts.forEach((portId, idx) => {
      const pos = getPortPosition(idx, outPorts.length, width, height, direction, 'source');
      ports.push({
        id: `${node.id}:${portId}`,
        x: pos.x,
        y: pos.y,
        layoutOptions: {
          'elk.port.side': outSide,
          'elk.port.index': String(idx),
        },
      });
    });

    return {
      id: node.id,
      width,
      height,
      layoutOptions: {
        'elk.portConstraints': 'FIXED_POS',
      },
      ports,
    };
  });

  const nodeById = new Map(dsl.nodes.map((n) => [n.id, n]));
  const edges = dsl.edges.map((edge) => {
    const srcNode = nodeById.get(edge.source);
    const validSrcPorts = srcNode ? getSourcePortIds(srcNode) : ['__out__'];
    const srcPortId =
      edge.sourcePort && validSrcPorts.includes(edge.sourcePort)
        ? edge.sourcePort
        : (validSrcPorts[0] ?? '__out__');
    const tgtPortId = edge.targetPort ?? '__in__';

    return {
      id: edge.id,
      sources: [`${edge.source}:${srcPortId}`],
      targets: [`${edge.target}:${tgtPortId}`],
      ...(edge.label
        ? {
            labels: [
              {
                text: edge.label,
                width: Math.max(48, edge.label.length * 12),
                height: 20,
              },
            ],
          }
        : {}),
    };
  });

  const graph = await elk.layout({
    id: compact ? 'compact-root' : 'studio-root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': compact ? '40' : '64',
      'elk.layered.spacing.nodeNodeBetweenLayers': compact ? '52' : '96',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
    },
    children,
    edges,
  });

  const nodePositions: Record<string, { x: number; y: number }> = {};
  for (const child of graph.children ?? []) {
    if (child.x !== undefined && child.y !== undefined) {
      nodePositions[child.id] = { x: Math.round(child.x), y: Math.round(child.y) };
    }
  }

  const edgeRoutes: Record<string, Array<{ x: number; y: number }>> = {};
  const edgeLabelPositions: Record<string, { x: number; y: number }> = {};
  for (const edge of graph.edges ?? []) {
    const extEdge = edge as {
      id: string;
      sections?: Array<{
        startPoint: { x: number; y: number };
        bendPoints?: Array<{ x: number; y: number }>;
        endPoint: { x: number; y: number };
      }>;
      labels?: Array<{ x?: number; y?: number; width?: number; height?: number }>;
    };
    const section = extEdge.sections?.[0];
    if (section) {
      edgeRoutes[extEdge.id] = [
        section.startPoint,
        ...(section.bendPoints ?? []),
        section.endPoint,
      ];
    }
    const label = extEdge.labels?.[0];
    if (label && label.x !== undefined && label.y !== undefined) {
      edgeLabelPositions[extEdge.id] = {
        x: Math.round(label.x + (label.width ?? 0) / 2),
        y: Math.round(label.y + (label.height ?? 0) / 2),
      };
    }
  }

  return { nodePositions, edgeRoutes, edgeLabelPositions };
}
