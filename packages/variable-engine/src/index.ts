import type {
  BindingExpr,
  RefBinding,
  ValueType,
  WorkflowDSL,
  WorkflowNode,
} from '@studio/workflow-dsl';

export interface ScopedVariableOption {
  token: string;
  label: string;
  scope: RefBinding['scope'];
  sourceId?: string;
  path: string[];
  type: ValueType;
  description?: string;
}

export interface RuntimeVariableContext {
  start: Record<string, unknown>;
  nodes: Record<
    string,
    {
      output?: Record<string, unknown>;
      artifacts?: Array<Record<string, unknown>>;
    }
  >;
  loop?: { index: number; iteration: number; item?: unknown };
  state: Record<string, unknown>;
  env?: Record<string, unknown>;
}

/**
 * 计算某个节点在当前拓扑下可见的上游变量列表（前后端同构）
 */
export function resolveAvailableVariables(
  dsl: WorkflowDSL,
  targetNodeId: string,
): ScopedVariableOption[] {
  const options: ScopedVariableOption[] = [];
  const nodeMap = new Map<string, WorkflowNode>(dsl.nodes.map((n) => [n.id, n]));

  // 1. Start inputs (merge start node config.inputs with top-level dsl.inputs; start node takes precedence)
  const startNode = dsl.nodes.find((n) => n.type === 'start');
  const seenInputKeys = new Set<string>();
  const mergedInputs = [
    ...(startNode && startNode.type === 'start' ? startNode.config.inputs : []),
    ...dsl.inputs,
  ];
  for (const input of mergedInputs) {
    if (seenInputKeys.has(input.key)) continue;
    seenInputKeys.add(input.key);
    options.push({
      token: `start.${input.key}`,
      label: `Start.${input.key}`,
      scope: 'start',
      path: [input.key],
      type: input.type,
      description: input.description,
    });
  }

  // 2. Flow state variables
  for (const st of dsl.flowStateSchema) {
    options.push({
      token: `state.${st.key}`,
      label: `State.${st.key}`,
      scope: 'state',
      path: [st.key],
      type: st.type,
      description: st.description,
    });
  }

  // 3. Reverse BFS from targetNodeId (excluding rework edges targeting downstream) to find ancestors
  const revAdj = new Map<string, string[]>();
  for (const edge of dsl.edges) {
    if (edge.isRework) continue;
    const list = revAdj.get(edge.target) ?? [];
    list.push(edge.source);
    revAdj.set(edge.target, list);
  }

  const ancestors = new Set<string>();
  const queue = [...(revAdj.get(targetNodeId) ?? [])];
  for (const edge of dsl.edges) {
    if (edge.isRework && edge.target === targetNodeId) {
      queue.push(edge.source);
    }
  }
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === targetNodeId || ancestors.has(curr)) continue;
    ancestors.add(curr);
    for (const prev of revAdj.get(curr) ?? []) {
      if (prev !== targetNodeId && !ancestors.has(prev)) queue.push(prev);
    }
  }

  let hasLoopContext = false;
  for (const ancId of ancestors) {
    const node = nodeMap.get(ancId);
    if (!node) continue;

    if (node.type === 'loop') {
      hasLoopContext = true;
    }

    if (node.type === 'agent' || node.type === 'supervisor') {
      options.push({
        token: `${node.id}.output`,
        label: `${node.label}.output`,
        scope: 'node',
        sourceId: node.id,
        path: ['output'],
        type: 'object',
        description: `${node.label} 完整结构化输出`,
      });
      for (const field of node.config.outputSchema) {
        options.push({
          token: `${node.id}.output.${field.key}`,
          label: `${node.label}.output.${field.key}`,
          scope: 'node',
          sourceId: node.id,
          path: ['output', field.key],
          type: field.type,
          description: field.description,
        });
      }
      options.push({
        token: `${node.id}.artifacts`,
        label: `${node.label}.artifacts`,
        scope: 'node',
        sourceId: node.id,
        path: ['artifacts'],
        type: 'array',
        description: `${node.label} 产生的产物引用列表`,
      });
    } else if (node.type === 'subflow') {
      options.push({
        token: `${node.id}.output`,
        label: `${node.label}.output`,
        scope: 'node',
        sourceId: node.id,
        path: ['output'],
        type: 'object',
        description: `${node.label} 子流程完整输出`,
      });
      options.push({
        token: `${node.id}.artifacts`,
        label: `${node.label}.artifacts`,
        scope: 'node',
        sourceId: node.id,
        path: ['artifacts'],
        type: 'array',
        description: `${node.label} 子流程产物引用列表`,
      });
    } else if (node.type === 'human') {
      for (const field of node.config.formSchema) {
        options.push({
          token: `${node.id}.output.${field.key}`,
          label: `${node.label}.output.${field.key}`,
          scope: 'node',
          sourceId: node.id,
          path: ['output', field.key],
          type: field.type,
          description: field.description,
        });
      }
    }
  }

  if (
    !hasLoopContext &&
    dsl.nodes.some((n) => n.type === 'loop' && n.config.bodyEntryNodeId === targetNodeId)
  ) {
    hasLoopContext = true;
  }

  if (hasLoopContext) {
    options.push(
      {
        token: 'loop.index',
        label: 'Loop.index',
        scope: 'loop',
        path: ['index'],
        type: 'number',
        description: '当前循环下标（从 0 开始）',
      },
      {
        token: 'loop.iteration',
        label: 'Loop.iteration',
        scope: 'loop',
        path: ['iteration'],
        type: 'number',
        description: '当前循环轮次（从 1 开始）',
      },
      {
        token: 'loop.item',
        label: 'Loop.item',
        scope: 'loop',
        path: ['item'],
        type: 'object',
        description: '当前遍历元素（for_each 模式）',
      },
    );
  }

  return options;
}

export function resolveRefValue(ref: RefBinding, ctx: RuntimeVariableContext): unknown {
  let root: unknown;
  switch (ref.scope) {
    case 'start':
      root = ctx.start;
      break;
    case 'node':
      root = ref.sourceId ? ctx.nodes[ref.sourceId] : undefined;
      break;
    case 'loop':
      root = ctx.loop;
      break;
    case 'state':
      root = ctx.state;
      break;
    case 'env':
      root = ctx.env;
      break;
  }

  let current: unknown = root;
  for (const segment of ref.path) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function resolveBinding(expr: BindingExpr, ctx: RuntimeVariableContext): unknown {
  switch (expr.kind) {
    case 'literal':
      return expr.value;
    case 'ref':
      return resolveRefValue(expr, ctx);
    case 'template':
      return renderInstructionTemplate(expr, ctx);
    case 'expr':
      return expr.expression;
  }
}

export function renderInstructionTemplate(
  expr: Extract<BindingExpr, { kind: 'template' }>,
  ctx: RuntimeVariableContext,
): string {
  let rendered = expr.template;
  for (const item of expr.refs) {
    const val = resolveRefValue(item.ref, ctx);
    const replacement =
      val === undefined || val === null
        ? '(暂无)'
        : typeof val === 'string'
          ? val
          : JSON.stringify(val);
    rendered = rendered.split(`{{${item.token}}}`).join(replacement);
  }
  return rendered;
}
