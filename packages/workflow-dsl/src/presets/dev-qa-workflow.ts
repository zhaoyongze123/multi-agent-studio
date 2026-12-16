import type { WorkflowDSL } from '../schema.js';

/**
 * 预置 PoC 核心验收流程：
 * 需求分析 -> 开发 Agent -> 并行(业务验收 + 技术测试) -> FEEL 条件判断 -> 不通过返工 -> 人工确认 -> 报告交付
 */
export const DEV_QA_WORKFLOW_PRESET: WorkflowDSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_dev_qa_acceptance',
  meta: {
    name: '企业研发与业务验收协作流程',
    description:
      '覆盖需求拆解、代码开发、并行业务验收与技术测试、条件返工循环、人工确认挂起及最终交付报告生成。',
    category: '研发交付',
    tags: ['PoC', 'A2A', 'HITL', 'Parallel', 'Rework'],
  },
  inputs: [
    {
      key: 'requirement',
      type: 'string',
      required: true,
      description: '业务需求描述',
    },
    {
      key: 'priority',
      type: 'string',
      required: false,
      description: '优先级（P0/P1/P2）',
    },
  ],
  outputs: [
    {
      key: 'finalReport',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_report', path: ['output'] },
    },
  ],
  flowStateSchema: [
    {
      key: 'reworkCount',
      type: 'number',
      description: '累计返工次数',
    },
  ],
  nodes: [
    {
      id: 'nd_start',
      type: 'start',
      label: '需求提交',
      config: {
        trigger: 'chat',
        inputs: [
          { key: 'requirement', type: 'string', required: true, description: '业务需求描述' },
        ],
      },
    },
    {
      id: 'nd_req',
      type: 'agent',
      label: '需求分析 Agent',
      config: {
        agentRef: { workbenchAgentId: 'requirement-agent', displayName: 'Requirement Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '请分析以下业务需求并拆解结构化开发任务与验收标准：\n{{start.requirement}}',
          refs: [{ token: 'start.requirement', ref: { kind: 'ref', scope: 'start', path: ['requirement'] } }],
        },
        inputBindings: {
          requirement: { kind: 'ref', scope: 'start', path: ['requirement'] },
        },
        artifactBindings: [],
        outputSchema: [
          { key: 'tasks', type: 'array', required: true, description: '开发任务清单' },
          { key: 'acceptanceCriteria', type: 'array', required: true, description: '验收标准' },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'new_per_attempt',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: { maxAttempts: 2, backoff: 'fixed', initialDelayMs: 500, retryOn: ['timeout', 'network'] },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_dev',
      type: 'agent',
      label: '开发 Agent',
      config: {
        agentRef: { workbenchAgentId: 'developer-agent', displayName: 'Developer Agent' },
        instructionTemplate: {
          kind: 'template',
          template:
            '请根据需求分析结果进行开发并产出交付物：\n任务清单：{{nd_req.output.tasks}}\n若有返工意见请一并修复：{{nd_biz.output.issues}}',
          refs: [
            { token: 'nd_req.output.tasks', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_req', path: ['output', 'tasks'] } },
            { token: 'nd_biz.output.issues', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_biz', path: ['output', 'issues'] } },
          ],
        },
        inputBindings: {
          spec: { kind: 'ref', scope: 'node', sourceId: 'nd_req', path: ['output'] },
          feedback: { kind: 'ref', scope: 'node', sourceId: 'nd_biz', path: ['output'] },
        },
        artifactBindings: [],
        outputSchema: [
          { key: 'version', type: 'number', required: true },
          { key: 'summary', type: 'string', required: true },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: { maxAttempts: 2, backoff: 'fixed', initialDelayMs: 500, retryOn: ['timeout', 'network'] },
          onError: 'fail_workflow',
          sideEffectLevel: 'mutating',
        },
      },
    },
    {
      id: 'nd_parallel',
      type: 'parallel',
      label: '并行验收与测试',
      config: {
        branches: ['biz_review', 'tech_test'],
        joinPolicy: 'all',
        failurePolicy: 'fail_fast',
        mergeStrategy: 'by_branch_key',
      },
    },
    {
      id: 'nd_biz',
      type: 'agent',
      label: '业务验收 Agent',
      config: {
        agentRef: { workbenchAgentId: 'business-agent', displayName: 'Business Agent' },
        instructionTemplate: {
          kind: 'template',
          template:
            '请对照验收标准核验开发产物：\n验收标准：{{nd_req.output.acceptanceCriteria}}\n开发摘要：{{nd_dev.output.summary}}',
          refs: [
            { token: 'nd_req.output.acceptanceCriteria', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_req', path: ['output', 'acceptanceCriteria'] } },
            { token: 'nd_dev.output.summary', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['output', 'summary'] } },
          ],
        },
        inputBindings: {
          criteria: { kind: 'ref', scope: 'node', sourceId: 'nd_req', path: ['output', 'acceptanceCriteria'] },
          devOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['output'] },
        },
        artifactBindings: [{ kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['artifacts'] }],
        outputSchema: [
          { key: 'passed', type: 'boolean', required: true },
          { key: 'issues', type: 'array', required: false },
          { key: 'score', type: 'number', required: false },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'new_per_attempt',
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
    },
    {
      id: 'nd_test',
      type: 'agent',
      label: '技术测试 Agent',
      config: {
        agentRef: { workbenchAgentId: 'test-agent', displayName: 'Test Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '请对开发交付物执行自动化技术检查：\n{{nd_dev.output.summary}}',
          refs: [{ token: 'nd_dev.output.summary', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['output', 'summary'] } }],
        },
        inputBindings: {
          devOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['output'] },
        },
        artifactBindings: [{ kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['artifacts'] }],
        outputSchema: [
          { key: 'passed', type: 'boolean', required: true },
          { key: 'coverage', type: 'number', required: true },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'new_per_attempt',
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
    },
    {
      id: 'nd_cond',
      type: 'condition',
      label: '验收门禁判断',
      config: {
        branches: [
          {
            id: 'passed',
            label: '全部通过',
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression: 'nd_biz.output.passed = true and nd_test.output.passed = true',
            },
            priority: 1,
          },
        ],
        defaultBranchId: 'rework',
      },
    },
    {
      id: 'nd_human',
      type: 'human',
      label: '发布前人工确认',
      config: {
        interactionType: 'approve',
        promptTemplate: {
          kind: 'template',
          template: '开发与双路验收已通过（业务评分 {{nd_biz.output.score}}，测试覆盖率 {{nd_test.output.coverage}}%），请确认是否交付最终报告。',
          refs: [
            { token: 'nd_biz.output.score', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_biz', path: ['output', 'score'] } },
            { token: 'nd_test.output.coverage', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_test', path: ['output', 'coverage'] } },
          ],
        },
        formSchema: [
          { key: 'approved', type: 'boolean', required: true, description: '是否批准发布' },
          { key: 'comment', type: 'string', required: false, description: '审批备注' },
        ],
        contextBindings: {
          bizReview: { kind: 'ref', scope: 'node', sourceId: 'nd_biz', path: ['output'] },
          techTest: { kind: 'ref', scope: 'node', sourceId: 'nd_test', path: ['output'] },
        },
        timeoutSeconds: 86400,
        timeoutAction: 'escalate',
      },
    },
    {
      id: 'nd_report',
      type: 'agent',
      label: '交付报告 Agent',
      config: {
        agentRef: { workbenchAgentId: 'report-agent', displayName: 'Report Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '请汇总开发结果、业务验收、技术测试与人工审批意见（{{nd_human.output.comment}}），生成最终交付报告。',
          refs: [{ token: 'nd_human.output.comment', ref: { kind: 'ref', scope: 'node', sourceId: 'nd_human', path: ['output', 'comment'] } }],
        },
        inputBindings: {
          dev: { kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['output'] },
          biz: { kind: 'ref', scope: 'node', sourceId: 'nd_biz', path: ['output'] },
          test: { kind: 'ref', scope: 'node', sourceId: 'nd_test', path: ['output'] },
          human: { kind: 'ref', scope: 'node', sourceId: 'nd_human', path: ['output'] },
        },
        artifactBindings: [{ kind: 'ref', scope: 'node', sourceId: 'nd_dev', path: ['artifacts'] }],
        outputSchema: [
          { key: 'title', type: 'string', required: true },
          { key: 'status', type: 'string', required: true },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'new_per_attempt',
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
    },
    {
      id: 'nd_end',
      type: 'end',
      label: '交付完成',
      config: {
        outputs: [
          { key: 'report', value: { kind: 'ref', scope: 'node', sourceId: 'nd_report', path: ['output'] } },
        ],
        deliverArtifacts: [
          { kind: 'ref', scope: 'node', sourceId: 'nd_report', path: ['artifacts'] },
        ],
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'nd_start', target: 'nd_req' },
    { id: 'e2', source: 'nd_req', target: 'nd_dev' },
    { id: 'e3', source: 'nd_dev', target: 'nd_parallel' },
    { id: 'e4', source: 'nd_parallel', target: 'nd_biz', sourcePort: 'biz_review', label: '业务分支' },
    { id: 'e5', source: 'nd_parallel', target: 'nd_test', sourcePort: 'tech_test', label: '技术分支' },
    { id: 'e6', source: 'nd_biz', target: 'nd_cond' },
    { id: 'e7', source: 'nd_test', target: 'nd_cond' },
    { id: 'e8', source: 'nd_cond', target: 'nd_human', sourcePort: 'passed', label: '验收通过' },
    {
      id: 'e9',
      source: 'nd_cond',
      target: 'nd_dev',
      sourcePort: 'rework',
      label: '打回返工',
      isRework: true,
      maxReworkCount: 3,
    },
    { id: 'e10', source: 'nd_human', target: 'nd_report' },
    { id: 'e11', source: 'nd_report', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_req: { x: 300, y: 200 },
    nd_dev: { x: 560, y: 200 },
    nd_parallel: { x: 820, y: 200 },
    nd_biz: { x: 1080, y: 100 },
    nd_test: { x: 1080, y: 300 },
    nd_cond: { x: 1360, y: 200 },
    nd_human: { x: 1640, y: 200 },
    nd_report: { x: 1900, y: 200 },
    nd_end: { x: 2160, y: 200 },
  },
};
