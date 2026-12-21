import { analyzeFeelExpression } from '@studio/expression-engine';
import type { BindingExpr, WorkflowDSL, WorkflowNode } from './schema.js';
import { resolveWorkflowInputs } from './schema.js';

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

/**
 * 可选资源上下文：由调用方（前端 Studio / 后端发布接口）注入当前可用的 Agent 与工作流清单，
 * 用于发布前资源引用校验。未传入时不执行对应检查，避免纯 DSL 校验依赖外部数据。
 */
export interface ValidationContext {
  agentIds?: string[];
  workflowIds?: string[];
}

interface CollectedRef {
  scope: string;
  sourceId?: string;
  path?: string[];
}

function collectRefs(expr: BindingExpr | undefined): CollectedRef[] {
  if (!expr) return [];
  if (expr.kind === 'ref') {
    return [{ scope: expr.scope, sourceId: expr.sourceId, path: expr.path }];
  }
  if (expr.kind === 'template') {
    return expr.refs.map((r) => ({
      scope: r.ref.scope,
      sourceId: r.ref.sourceId,
      path: r.ref.path,
    }));
  }
  return [];
}

function collectNodeRefs(node: WorkflowNode): CollectedRef[] {
  const refs: CollectedRef[] = [];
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

function findDuplicateKeys(items: Array<{ key: string }>): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const item of items) {
    if (seen.has(item.key)) dup.add(item.key);
    seen.add(item.key);
  }
  return Array.from(dup);
}

export function validateWorkflow(
  dsl: WorkflowDSL,
  context: ValidationContext = {},
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const nodeMap = new Map<string, WorkflowNode>();
  const agentIdSet = context.agentIds ? new Set(context.agentIds) : null;
  const workflowIdSet = context.workflowIds ? new Set(context.workflowIds) : null;
  const inputKeys = new Set(resolveWorkflowInputs(dsl).map((i) => i.key));
  const stateKeys = new Set(dsl.flowStateSchema.map((s) => s.key));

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
  const nonReworkAdj = new Map<string, string[]>();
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
    if (!edge.isRework) {
      const forwardList = nonReworkAdj.get(edge.source) ?? [];
      forwardList.push(edge.target);
      nonReworkAdj.set(edge.source, forwardList);
    }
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

  // 计算节点的上游集合：与 variable-engine 保持一致——沿非返工反向边回溯，
  // 并允许返工边（指向当前节点）的源节点作为其上游，从而支持返工节点引用返工意见。
  const revForwardAdj = new Map<string, string[]>();
  for (const edge of dsl.edges) {
    if (edge.isRework) continue;
    const list = revForwardAdj.get(edge.target) ?? [];
    list.push(edge.source);
    revForwardAdj.set(edge.target, list);
  }
  const upstreamCache = new Map<string, Set<string>>();
  function upstreamSetOf(targetNodeId: string): Set<string> {
    const cached = upstreamCache.get(targetNodeId);
    if (cached) return cached;
    const ancestors = new Set<string>();
    const queue = [...(revForwardAdj.get(targetNodeId) ?? [])];
    for (const edge of dsl.edges) {
      if (edge.isRework && edge.target === targetNodeId) queue.push(edge.source);
    }
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === targetNodeId || ancestors.has(curr)) continue;
      ancestors.add(curr);
      for (const prev of revForwardAdj.get(curr) ?? []) {
        if (prev !== targetNodeId && !ancestors.has(prev)) queue.push(prev);
      }
    }
    upstreamCache.set(targetNodeId, ancestors);
    return ancestors;
  }
  function isUpstreamOf(sourceId: string, targetNodeId: string): boolean {
    return upstreamSetOf(targetNodeId).has(sourceId);
  }

  // 变量定义重复键校验（start.config.inputs 为输入单一事实源；legacy dsl.inputs 由归一化层去重）
  const startInputDefs = startNode && startNode.type === 'start' ? startNode.config.inputs : [];
  const duplicateInputs = findDuplicateKeys(startInputDefs);
  if (duplicateInputs.length > 0) {
    issues.push({
      severity: 'error',
      code: 'DUPLICATE_INPUT_KEY',
      message: `工作流输入存在重复字段名：${duplicateInputs.join('、')}`,
    });
  }
  const duplicateStates = findDuplicateKeys(dsl.flowStateSchema);
  if (duplicateStates.length > 0) {
    issues.push({
      severity: 'error',
      code: 'DUPLICATE_STATE_KEY',
      message: `全局共享状态存在重复字段名：${duplicateStates.join('、')}`,
    });
  }

  // Node-specific & variable reference checks
  for (const node of dsl.nodes) {
    if (node.type === 'agent' || node.type === 'supervisor') {
      const agentId =
        node.type === 'agent'
          ? node.config.agentRef.workbenchAgentId
          : node.config.supervisorAgentRef.workbenchAgentId;
      if (agentIdSet && !agentIdSet.has(agentId)) {
        issues.push({
          severity: 'error',
          code: 'MISSING_AGENT_REFERENCE',
          nodeId: node.id,
          message: `节点 "${node.label}" 引用的智能体 "${agentId}" 当前不可用（未在 Agent 目录中发现或已停用）`,
        });
      }
      if (node.type === 'supervisor') {
        for (const member of node.config.memberAgents) {
          const memberId = member.agentRef.workbenchAgentId;
          if (agentIdSet && !agentIdSet.has(memberId)) {
            issues.push({
              severity: 'error',
              code: 'MISSING_AGENT_REFERENCE',
              nodeId: node.id,
              message: `主管节点 "${node.label}" 的成员智能体 "${memberId}" 当前不可用（未在 Agent 目录中发现或已停用）`,
            });
          }
        }
      }
      const duplicateOutputs = findDuplicateKeys(node.config.outputSchema);
      if (duplicateOutputs.length > 0) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_OUTPUT_KEY',
          nodeId: node.id,
          message: `节点 "${node.label}" 的输出字段存在重复键：${duplicateOutputs.join('、')}`,
        });
      }
    }

    if (node.type === 'end') {
      const duplicateOutputs = findDuplicateKeys(node.config.outputs);
      if (duplicateOutputs.length > 0) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_OUTPUT_KEY',
          nodeId: node.id,
          message: `结束节点 "${node.label}" 的输出字段存在重复键：${duplicateOutputs.join('、')}`,
        });
      }
    }

    if (node.type === 'condition') {
      const outEdges = dsl.edges.filter((e) => e.source === node.id);
      const portSet = new Set(outEdges.map((e) => e.sourcePort).filter(Boolean));
      const branchIdSet = new Set<string>();
      for (const b of node.config.branches) {
        if (branchIdSet.has(b.id)) {
          issues.push({
            severity: 'error',
            code: 'DUPLICATE_CONDITION_BRANCH',
            nodeId: node.id,
            message: `条件节点 "${node.label}" 存在重复分支 ID "${b.id}"`,
          });
        }
        branchIdSet.add(b.id);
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
          if (!isUpstreamOf(root, node.id)) {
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
      const branchNames = new Set<string>();
      for (const branch of node.config.branches) {
        if (branchNames.has(branch)) {
          issues.push({
            severity: 'error',
            code: 'DUPLICATE_PARALLEL_BRANCH',
            nodeId: node.id,
            message: `并行节点 "${node.label}" 存在重复分支 "${branch}"`,
          });
        }
        branchNames.add(branch);
        if (!outEdges.some((e) => e.sourcePort === branch)) {
          issues.push({
            severity: 'error',
            code: 'MISSING_PARALLEL_BRANCH_EDGE',
            nodeId: node.id,
            message: `并行节点 "${node.label}" 的分支 "${branch}" 缺少出边`,
          });
        }
      }
    }

    if (node.type === 'loop') {
      if (!nodeMap.has(node.config.bodyEntryNodeId) || node.config.bodyEntryNodeId === node.id) {
        issues.push({
          severity: 'error',
          code: 'INVALID_LOOP_BODY',
          nodeId: node.id,
          message: `循环节点 "${node.label}" 的循环入口节点 "${node.config.bodyEntryNodeId}" 不存在`,
        });
      }
    }

    if (node.type === 'subflow') {
      if (node.config.targetWorkflowId === 'pending_selection') {
        issues.push({
          severity: 'error',
          code: 'MISSING_SUBFLOW_TARGET',
          nodeId: node.id,
          message: `子流程节点 "${node.label}" 尚未选择目标工作流`,
        });
      } else if (
        workflowIdSet &&
        node.config.targetWorkflowId !== dsl.workflowId &&
        !workflowIdSet.has(node.config.targetWorkflowId)
      ) {
        issues.push({
          severity: 'error',
          code: 'MISSING_SUBFLOW_TARGET',
          nodeId: node.id,
          message: `子流程节点 "${node.label}" 引用的工作流 "${node.config.targetWorkflowId}" 不存在`,
        });
      }
      if (node.config.targetWorkflowId === dsl.workflowId) {
        issues.push({
          severity: 'error',
          code: 'SELF_RECURSIVE_SUBFLOW',
          nodeId: node.id,
          message: `子流程节点 "${node.label}" 不能递归引用当前工作流自身`,
        });
      }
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
        } else if (!isUpstreamOf(ref.sourceId, node.id)) {
          issues.push({
            severity: 'error',
            code: 'BROKEN_VARIABLE_REF',
            nodeId: node.id,
            message: `节点 "${node.label}" 引用的节点 "${ref.sourceId}" 不是上游节点，请检查连线方向`,
          });
        }
      } else if (ref.scope === 'start') {
        // start 引用统一按 resolveWorkflowInputs 的单一事实源校验
        const pathKey = ref.path?.[0];
        if (pathKey && inputKeys.size > 0 && !inputKeys.has(pathKey)) {
          issues.push({
            severity: 'error',
            code: 'BROKEN_INPUT_REF',
            nodeId: node.id,
            message: `节点 "${node.label}" 引用了未定义的工作流输入 "${pathKey}"`,
          });
        }
      } else if (ref.scope === 'state') {
        const stateKey = ref.path?.[0];
        if (stateKey && !stateKeys.has(stateKey)) {
          issues.push({
            severity: 'error',
            code: 'BROKEN_STATE_REF',
            nodeId: node.id,
            message: `节点 "${node.label}" 引用了未定义的全局状态变量 "${stateKey}"`,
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
