import { analyzeFeelExpression } from '@studio/expression-engine';
import type { BindingExpr, WorkflowDSL, WorkflowNode } from './schema.js';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  nodeId?: string;
  edgeId?: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

function collectRefs(expr: BindingExpr | undefined): Array<{ scope: string; sourceId?: string }> {
  if (!expr) return [];
  if (expr.kind === 'ref') return [{ scope: expr.scope, sourceId: expr.sourceId }];
  if (expr.kind === 'template') {
    return expr.refs.map((r) => ({ scope: r.ref.scope, sourceId: r.ref.sourceId }));
  }
  return [];
}

function collectNodeRefs(node: WorkflowNode): Array<{ scope: string; sourceId?: string }> {
  const refs: Array<{ scope: string; sourceId?: string }> = [];
  switch (node.type) {
    case 'agent':
      refs.push(...collectRefs(node.config.instructionTemplate));
      Object.values(node.config.inputBindings).forEach((b) => refs.push(...collectRefs(b)));
      node.config.artifactBindings.forEach((b) => refs.push(...collectRefs(b)));
      break;
    case 'supervisor':
      refs.push(...collectRefs(node.config.goalTemplate));
      break;
    case 'human':
      refs.push(...collectRefs(node.config.promptTemplate));
      Object.values(node.config.contextBindings).forEach((b) => refs.push(...collectRefs(b)));
      break;
    case 'subflow':
      Object.values(node.config.inputBindings).forEach((b) => refs.push(...collectRefs(b)));
      break;
    case 'end':
      node.config.outputs.forEach((o) => refs.push(...collectRefs(o.value)));
      node.config.deliverArtifacts.forEach((b) => refs.push(...collectRefs(b)));
      refs.push(...collectRefs(node.config.summaryTemplate));
      break;
    case 'loop':
      refs.push(...collectRefs(node.config.itemsExpr));
      break;
    default:
      break;
  }
  return refs;
}

export function validateWorkflow(dsl: WorkflowDSL): ValidationResult {
  const issues: ValidationIssue[] = [];
  const nodeMap = new Map<string, WorkflowNode>();

  for (const node of dsl.nodes) {
    if (nodeMap.has(node.id)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_NODE_ID',
        nodeId: node.id,
        message: `重复的节点 ID: ${node.id}`,
      });
    }
    nodeMap.set(node.id, node);
  }

  const startNodes = dsl.nodes.filter((n) => n.type === 'start');
  if (startNodes.length !== 1) {
    issues.push({
      severity: 'error',
      code: 'INVALID_START_COUNT',
      message: `工作流必须包含且仅包含 1 个 Start 节点（当前 ${startNodes.length} 个）`,
    });
  }

  const endNodes = dsl.nodes.filter((n) => n.type === 'end');
  if (endNodes.length === 0) {
    issues.push({
      severity: 'error',
      code: 'MISSING_END_NODE',
      message: '工作流必须包含至少 1 个 End 节点',
    });
  }

  const adj = new Map<string, string[]>();
  for (const edge of dsl.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) {
      issues.push({
        severity: 'error',
        code: 'DANGLING_EDGE',
        edgeId: edge.id,
        message: `连线 ${edge.id} 引用了不存在的节点 (${edge.source} -> ${edge.target})`,
      });
      continue;
    }
    if (edge.isRework && (!edge.maxReworkCount || edge.maxReworkCount < 1)) {
      issues.push({
        severity: 'error',
        code: 'UNBOUNDED_REWORK',
        edgeId: edge.id,
        message: `返工连线 ${edge.id} 必须配置 maxReworkCount 上限`,
      });
    }
    const list = adj.get(edge.source) ?? [];
    list.push(edge.target);
    adj.set(edge.source, list);
  }

  // Reachability from start
  const startNode = startNodes[0];
  const reachable = new Set<string>();
  if (startNode) {
    const queue = [startNode.id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (reachable.has(curr)) continue;
      reachable.add(curr);
      for (const next of adj.get(curr) ?? []) {
        if (!reachable.has(next)) queue.push(next);
      }
    }
    for (const node of dsl.nodes) {
      if (!reachable.has(node.id)) {
        issues.push({
          severity: 'error',
          code: 'UNREACHABLE_NODE',
          nodeId: node.id,
          message: `节点 "${node.label}" (${node.id}) 不可达`,
        });
      }
    }
  }

  // Cycle detection excluding bounded rework edges and loop bodies
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const nonReworkAdj = new Map<string, string[]>();
  for (const edge of dsl.edges) {
    if (edge.isRework) continue;
    const list = nonReworkAdj.get(edge.source) ?? [];
    list.push(edge.target);
    nonReworkAdj.set(edge.source, list);
  }

  function dfsCycle(nodeId: string): boolean {
    visiting.add(nodeId);
    for (const next of nonReworkAdj.get(nodeId) ?? []) {
      const nextNode = nodeMap.get(next);
      if (nextNode?.type === 'loop') continue;
      if (visiting.has(next)) {
        issues.push({
          severity: 'error',
          code: 'UNBOUNDED_CYCLE',
          nodeId: next,
          message: `检测到未受控的环路经过节点 ${next}，请标记返工边 (isRework) 或使用 Loop 节点`,
        });
        return true;
      }
      if (!visited.has(next) && dfsCycle(next)) return true;
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  }

  if (startNode) {
    dfsCycle(startNode.id);
  }

  // Node-specific & variable reference checks
  for (const node of dsl.nodes) {
    if (node.type === 'condition') {
      const outEdges = dsl.edges.filter((e) => e.source === node.id);
      const portSet = new Set(outEdges.map((e) => e.sourcePort).filter(Boolean));
      for (const b of node.config.branches) {
        if (!portSet.has(b.id)) {
          issues.push({
            severity: 'error',
            code: 'MISSING_CONDITION_BRANCH_EDGE',
            nodeId: node.id,
            message: `条件节点 "${node.label}" 的分支 "${b.label}" (${b.id}) 缺少出边`,
          });
        }
      }
      if (!portSet.has(node.config.defaultBranchId)) {
        issues.push({
          severity: 'error',
          code: 'MISSING_DEFAULT_BRANCH_EDGE',
          nodeId: node.id,
          message: `条件节点 "${node.label}" 的默认分支 (${node.config.defaultBranchId}) 缺少出边`,
        });
      }
      for (const branch of node.config.branches) {
        const analysis = analyzeFeelExpression(branch.condition.expression);
        if (!analysis.ok) {
          issues.push({
            severity: 'error',
            code: 'INVALID_CONDITION_EXPRESSION',
            nodeId: node.id,
            message: `条件节点 "${node.label}" 的分支 "${branch.label}" FEEL 表达式无效：${analysis.error ?? '未知错误'}`,
          });
          continue;
        }
        for (const ref of analysis.references) {
          const root = ref.root;
          if (root === 'start' || root === 'state') continue;
          if (!nodeMap.has(root)) {
            issues.push({
              severity: 'error',
              code: 'BROKEN_VARIABLE_REF',
              nodeId: node.id,
              message: `条件节点 "${node.label}" 的分支 "${branch.label}" 引用了不存在的变量 "${ref.path.join('.')}"；节点输出应使用 "<节点ID>.output.<字段>"`,
            });
            continue;
          }
          if (root === node.id) {
            issues.push({
              severity: 'error',
              code: 'SELF_VARIABLE_REF',
              nodeId: node.id,
              message: `条件节点 "${node.label}" 不能引用自身输出`,
            });
            continue;
          }
          if (ref.path.length > 1 && ref.path[1] !== 'output') {
            issues.push({
              severity: 'error',
              code: 'BROKEN_VARIABLE_REF',
              nodeId: node.id,
              message: `条件节点 "${node.label}" 的分支 "${branch.label}" 引用了 "${ref.path.join('.')}"；节点输出应使用 "${root}.output.<字段>"`,
            });
            continue;
          }
          const queue = [root];
          const visited = new Set<string>();
          let upstream = false;
          while (queue.length > 0) {
            const current = queue.shift()!;
            if (current === node.id) {
              upstream = true;
              break;
            }
            if (visited.has(current)) continue;
            visited.add(current);
            queue.push(...(adj.get(current) ?? []));
          }
          if (!upstream) {
            issues.push({
              severity: 'error',
              code: 'BROKEN_VARIABLE_REF',
              nodeId: node.id,
              message: `条件节点 "${node.label}" 的分支 "${branch.label}" 引用的节点 "${root}" 不是上游节点`,
            });
          }
        }
      }
    }

    if (node.type === 'parallel') {
      const outEdges = dsl.edges.filter((e) => e.source === node.id);
      if (outEdges.length < 2) {
        issues.push({
          severity: 'warning',
          code: 'PARALLEL_SINGLE_BRANCH',
          nodeId: node.id,
          message: `并行节点 "${node.label}" 建议至少配置 2 个并行分支`,
        });
      }
    }

    if (node.type === 'subflow' && node.config.targetWorkflowId === dsl.workflowId) {
      issues.push({
        severity: 'error',
        code: 'SELF_RECURSIVE_SUBFLOW',
        nodeId: node.id,
        message: `子流程节点 "${node.label}" 不能递归引用当前工作流自身`,
      });
    }

    for (const ref of collectNodeRefs(node)) {
      if (ref.scope === 'node') {
        if (!ref.sourceId || !nodeMap.has(ref.sourceId)) {
          issues.push({
            severity: 'error',
            code: 'BROKEN_VARIABLE_REF',
            nodeId: node.id,
            message: `节点 "${node.label}" 引用了不存在的上游节点 "${ref.sourceId ?? ''}"`,
          });
        } else if (ref.sourceId === node.id) {
          issues.push({
            severity: 'error',
            code: 'SELF_VARIABLE_REF',
            nodeId: node.id,
            message: `节点 "${node.label}" 不能引用自身的输出变量`,
          });
        }
      }
    }
  }

  return {
    valid: issues.every((i) => i.severity !== 'error'),
    issues,
  };
}
