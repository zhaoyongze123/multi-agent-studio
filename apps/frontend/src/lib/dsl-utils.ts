import { resolveAvailableVariables } from '@studio/variable-engine';
import type { RefBinding, WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';

export interface WorkflowSourcePort {
  id: string;
  label: string;
}

/**
 * 条件节点的 defaultBranchId 可能已属于 branches，也可能作为独立兜底分支；
 * 统一生成去重后的端口列表，供节点卡片、ELK 布局与连线配置表单共享。
 */
export function getSourcePorts(
  node: WorkflowNode,
  options: { defaultBranchLabel?: string } = {},
): WorkflowSourcePort[] {
  if (node.type === 'condition') {
    const ports = node.config.branches.map((b) => ({ id: b.id, label: b.label }));
    if (!ports.some((p) => p.id === node.config.defaultBranchId)) {
      ports.push({ id: node.config.defaultBranchId, label: options.defaultBranchLabel ?? '兜底' });
    }
    return ports;
  }
  if (node.type === 'parallel') {
    return node.config.branches.map((b) => ({ id: b, label: b }));
  }
  return [];
}

export function syncInstructionRefs(
  templateText: string,
  dsl: WorkflowDSL,
  nodeId: string,
): Array<{ token: string; ref: RefBinding }> {
  const available = resolveAvailableVariables(dsl, nodeId);
  const byToken = new Map(available.map((v) => [v.token, v]));
  const matches = templateText.matchAll(/\{\{([a-zA-Z0-9_.-]+)\}\}/g);
  const refs: Array<{ token: string; ref: RefBinding }> = [];
  const seen = new Set<string>();

  for (const m of matches) {
    const token = m[1];
    if (!token || seen.has(token)) continue;
    seen.add(token);
    const found = byToken.get(token);
    if (found) {
      refs.push({
        token,
        ref: {
          kind: 'ref',
          scope: found.scope,
          sourceId: found.sourceId,
          path: found.path,
        },
      });
    }
  }
  return refs;
}

export function createBlankWorkflowDsl(workflowId: string, name: string, description = ''): WorkflowDSL {
  return {
    schemaVersion: '1.0',
    workflowId,
    meta: {
      name,
      description,
      category: '通用协作',
      tags: [],
    },
    inputs: [
      {
        key: 'task',
        type: 'string',
        required: true,
        description: '业务任务描述',
      },
    ],
    outputs: [],
    flowStateSchema: [],
    nodes: [
      {
        id: 'nd_start',
        type: 'start',
        label: '任务入口',
        config: {
          trigger: 'chat',
          inputs: [{ key: 'task', type: 'string', required: true, description: '业务任务描述' }],
        },
      },
      {
        id: 'nd_end',
        type: 'end',
        label: '结果交付',
        config: {
          outputs: [],
          deliverArtifacts: [],
        },
      },
    ],
    edges: [],
    layout: {
      nd_start: { x: 80, y: 180 },
      nd_end: { x: 640, y: 180 },
    },
  };
}

export function createNodeByType(
  type: 'agent' | 'supervisor' | 'condition' | 'parallel' | 'loop' | 'human' | 'subflow' | 'end',
  defaultAgentId = '',
): WorkflowNode {
  const suffix = Math.random().toString(36).slice(2, 6);
  const id = `nd_${type}_${suffix}`;

  switch (type) {
    case 'agent':
      return {
        id,
        type: 'agent',
        label: '智能体节点',
        config: {
          agentRef: { workbenchAgentId: defaultAgentId },
          instructionTemplate: {
            kind: 'template',
            template: '请处理以下任务：\n{{start.task}}',
            refs: [{ token: 'start.task', ref: { kind: 'ref', scope: 'start', path: ['task'] } }],
          },
          inputBindings: {},
          artifactBindings: [],
          outputSchema: [{ key: 'summary', type: 'string', required: false }],
          outputExtraction: 'post_parse',
          sessionPolicy: {
            mode: 'reuse_within_run',
            concurrencyMode: 'queue',
            isolationBoundary: 'run',
          },
          executionPolicy: {
            timeoutMs: 60_000,
            retry: { maxAttempts: 1, backoff: 'fixed', initialDelayMs: 500, retryOn: ['timeout'] },
            onError: 'fail_workflow',
            sideEffectLevel: 'read_only',
          },
        },
      };
    case 'condition':
      return {
        id,
        type: 'condition',
        label: '条件分支',
        config: {
          branches: [
            {
              id: 'branch_true',
              label: '条件成立',
              condition: { kind: 'expr', lang: 'feel', expression: 'true' },
              priority: 1,
            },
          ],
          defaultBranchId: 'branch_else',
        },
      };
    case 'parallel':
      return {
        id,
        type: 'parallel',
        label: '并行执行',
        config: {
          branches: ['branch_a', 'branch_b'],
          joinPolicy: 'all',
          failurePolicy: 'fail_fast',
          mergeStrategy: 'by_branch_key',
        },
      };
    case 'loop':
      return {
        id,
        type: 'loop',
        label: '循环控制',
        config: {
          mode: 'while',
          maxIterations: 3,
          bodyEntryNodeId: 'nd_start',
        },
      };
    case 'human':
      return {
        id,
        type: 'human',
        label: '人工介入',
        config: {
          interactionType: 'approve',
          formSchema: [
            { key: 'approved', type: 'boolean', required: true, description: '是否批准' },
            { key: 'comment', type: 'string', required: false, description: '处理备注' },
          ],
          contextBindings: {},
          timeoutSeconds: 86_400,
          timeoutAction: 'escalate',
        },
      };
    case 'supervisor':
      return {
        id,
        type: 'supervisor',
        label: 'Supervisor 协同',
        config: {
          supervisorAgentRef: { workbenchAgentId: defaultAgentId || 'sdk-supervisor-agent' },
          memberAgents: [],
          goalTemplate: {
            kind: 'template',
            template: '请统筹协调成员完成任务：\n{{start.task}}',
            refs: [{ token: 'start.task', ref: { kind: 'ref', scope: 'start', path: ['task'] } }],
          },
          maxTurns: 8,
          outputSchema: [],
          executionPolicy: {
            timeoutMs: 120_000,
            retry: { maxAttempts: 1, backoff: 'fixed', initialDelayMs: 500, retryOn: ['timeout'] },
            onError: 'fail_workflow',
            sideEffectLevel: 'read_only',
          },
        },
      };
    case 'subflow':
      return {
        id,
        type: 'subflow',
        label: '子流程调用',
        config: {
          targetWorkflowId: 'pending_selection',
          inputBindings: {},
          propagateHumanPause: true,
        },
      };
    case 'end':
      return {
        id,
        type: 'end',
        label: '结束节点',
        config: { outputs: [], deliverArtifacts: [] },
      };
  }
}

export type WorkflowTemplateId = 'single_agent' | 'review_approval' | 'parallel_summary' | 'blank';

export const WORKFLOW_STARTER_TEMPLATES: Array<{
  id: WorkflowTemplateId;
  title: string;
  description: string;
}> = [
  {
    id: 'single_agent',
    title: '单智能体助手',
    description: '开始 -> 智能体 -> 结束，最快 1 分钟跑通',
  },
  {
    id: 'review_approval',
    title: '智能分析 + 人工审批',
    description: '分析结果按条件分流，高风险自动转人工确认',
  },
  {
    id: 'parallel_summary',
    title: '多专家并行协作',
    description: '2 路智能体并行处理后汇总输出，适合多维度分析',
  },
  {
    id: 'blank',
    title: '空白画布',
    description: '仅含开始与结束节点，自由从零搭建',
  },
];

export function createWorkflowFromTemplate(
  templateId: WorkflowTemplateId,
  workflowId: string,
  name: string,
  description = '',
  defaultAgentId = 'deepseek-chat-agent',
): WorkflowDSL {
  const base = createBlankWorkflowDsl(workflowId, name, description);
  if (templateId === 'blank') {
    return base;
  }

  if (templateId === 'single_agent') {
    const agent = createNodeByType('agent', defaultAgentId);
    agent.id = 'nd_agent_main';
    agent.label = '业务处理智能体';
    return {
      ...base,
      nodes: [base.nodes[0]!, agent, base.nodes[1]!],
      edges: [
        { id: 'e_start_agent', source: 'nd_start', target: agent.id },
        { id: 'e_agent_end', source: agent.id, target: 'nd_end' },
      ],
      layout: {
        nd_start: { x: 80, y: 180 },
        [agent.id]: { x: 360, y: 180 },
        nd_end: { x: 680, y: 180 },
      },
    };
  }

  if (templateId === 'review_approval') {
    const agent = createNodeByType('agent', defaultAgentId);
    agent.id = 'nd_analyze';
    agent.label = '智能分析';
    if (agent.type === 'agent') {
      agent.config.outputSchema = [
        {
          key: 'needApproval',
          type: 'boolean',
          required: false,
          description: '是否需要人工审批',
          presentation: { label: '需要人工审批' },
        },
        {
          key: 'summary',
          type: 'string',
          required: false,
          description: '分析结论',
          presentation: { label: '分析结论' },
        },
      ];
    }
    const cond = createNodeByType('condition');
    cond.id = 'nd_route';
    cond.label = '风险分流';
    if (cond.type === 'condition') {
      cond.config.branches = [
        {
          id: 'branch_approve',
          label: '需人工审批',
          condition: { kind: 'expr', lang: 'feel', expression: 'nd_analyze.output.needApproval = true' },
          priority: 1,
        },
      ];
      cond.config.defaultBranchId = 'branch_direct';
    }
    const human = createNodeByType('human');
    human.id = 'nd_human_review';
    human.label = '人工复核';

    return {
      ...base,
      nodes: [base.nodes[0]!, agent, cond, human, base.nodes[1]!],
      edges: [
        { id: 'e_1', source: 'nd_start', target: agent.id },
        { id: 'e_2', source: agent.id, target: cond.id },
        { id: 'e_3', source: cond.id, sourcePort: 'branch_approve', label: '需人工审批', target: human.id },
        { id: 'e_4', source: cond.id, sourcePort: 'branch_direct', label: '直接交付', target: 'nd_end' },
        { id: 'e_5', source: human.id, target: 'nd_end' },
      ],
      layout: {
        nd_start: { x: 60, y: 180 },
        [agent.id]: { x: 300, y: 180 },
        [cond.id]: { x: 560, y: 180 },
        [human.id]: { x: 820, y: 80 },
        nd_end: { x: 1080, y: 180 },
      },
    };
  }

  // parallel_summary
  const parallel = createNodeByType('parallel');
  parallel.id = 'nd_parallel';
  parallel.label = '并行分配';
  const agentA = createNodeByType('agent', defaultAgentId);
  agentA.id = 'nd_expert_a';
  agentA.label = '专家 A 分析';
  const agentB = createNodeByType('agent', defaultAgentId);
  agentB.id = 'nd_expert_b';
  agentB.label = '专家 B 分析';
  const summary = createNodeByType('agent', defaultAgentId);
  summary.id = 'nd_summary';
  summary.label = '汇总结论';

  return {
    ...base,
    nodes: [base.nodes[0]!, parallel, agentA, agentB, summary, base.nodes[1]!],
    edges: [
      { id: 'e_1', source: 'nd_start', target: parallel.id },
      { id: 'e_2', source: parallel.id, sourcePort: 'branch_a', label: '分支 A', target: agentA.id },
      { id: 'e_3', source: parallel.id, sourcePort: 'branch_b', label: '分支 B', target: agentB.id },
      { id: 'e_4', source: agentA.id, target: summary.id },
      { id: 'e_5', source: agentB.id, target: summary.id },
      { id: 'e_6', source: summary.id, target: 'nd_end' },
    ],
    layout: {
      nd_start: { x: 60, y: 180 },
      [parallel.id]: { x: 280, y: 180 },
      [agentA.id]: { x: 540, y: 80 },
      [agentB.id]: { x: 540, y: 280 },
      [summary.id]: { x: 820, y: 180 },
      nd_end: { x: 1080, y: 180 },
    },
  };
}
