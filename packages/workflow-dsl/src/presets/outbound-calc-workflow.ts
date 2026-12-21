import type { WorkflowDSL } from '../schema.js';

/**
 * 客户业务演示流程：出库数据计算与维护审批流程
 * 1. 用户提交出库核对任务（批次号 + 业务规则）
 * 2. 数据计算 Agent 从出库业务系统取数并计算
 * 3. 维护 Agent 接收上游数据与计算结果，执行核验与业务判断
 * 4. 条件判断：
 *    - 通过 -> 发起审批 Agent（幂等发起审批）-> 完成
 *    - 不通过且未达最大循环次数 -> 携带维护反馈返回数据计算 Agent 重新取数计算
 *    - 达到最大循环次数仍未通过 -> 暂停流程并提示人工处理 -> 完成
 */
export const OUTBOUND_CALC_WORKFLOW_PRESET: WorkflowDSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_outbound_calc_maintenance',
  meta: {
    name: '出库数据计算与维护审批流程',
    description:
      '围绕出库业务取数计算、独立维护核验、有限次返工重算、超限人工介入及幂等审批发起的客户业务协作流程。',
    category: '出库核算',
    tags: ['出库计算', '维护核验', '循环返工', '审批发起', '人工介入'],
  },
  inputs: [
    {
      key: 'batchId',
      type: 'string',
      required: true,
      description: '出库批次号（如 BATCH-2026-001 或 BATCH-MAX-LOOP）',
    },
    {
      key: 'businessRule',
      type: 'string',
      required: true,
      description: '业务核验规则',
    },
    {
      key: 'applicant',
      type: 'string',
      required: false,
      description: '任务发起人',
    },
  ],
  outputs: [
    {
      key: 'calcResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
      presentation: { label: '出库数据计算结果', component: 'metric' },
    },
    {
      key: 'maintainResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_maintain', path: ['output'] },
      presentation: { label: '维护核验结论', component: 'summary' },
    },
    {
      key: 'approvalResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_approval', path: ['output'] },
      presentation: { label: '审批单回执', component: 'metric' },
    },
  ],
  flowStateSchema: [
    {
      key: 'reworkCount',
      type: 'number',
      description: '累计返工重算次数',
    },
  ],
  nodes: [
    {
      id: 'nd_start',
      type: 'start',
      label: '提交出库任务',
      config: {
        trigger: 'chat',
        inputs: [
          {
            key: 'batchId',
            type: 'string',
            required: true,
            description: '出库批次号（如 BATCH-2026-001 或 BATCH-MAX-LOOP）',
          },
          { key: 'businessRule', type: 'string', required: true, description: '业务核验规则' },
          { key: 'applicant', type: 'string', required: false, description: '任务发起人' },
        ],
      },
    },
    {
      id: 'nd_calc',
      type: 'agent',
      label: '数据计算 Agent',
      config: {
        agentRef: {
          workbenchAgentId: 'data-calculation-agent',
          displayName: '数据计算 Agent',
        },
        instructionTemplate: {
          kind: 'template',
          template:
            '请从出库业务系统获取批次 {{start.batchId}} 的最新出库明细，按规则「{{start.businessRule}}」完成汇总与差异率计算。\n若存在上游维护反馈请针对性复核：{{nd_maintain.output.feedback}}',
          refs: [
            {
              token: 'start.batchId',
              ref: { kind: 'ref', scope: 'start', path: ['batchId'] },
            },
            {
              token: 'start.businessRule',
              ref: { kind: 'ref', scope: 'start', path: ['businessRule'] },
            },
            {
              token: 'nd_maintain.output.feedback',
              ref: {
                kind: 'ref',
                scope: 'node',
                sourceId: 'nd_maintain',
                path: ['output', 'feedback'],
              },
            },
          ],
        },
        inputBindings: {
          batchId: { kind: 'ref', scope: 'start', path: ['batchId'] },
          businessRule: { kind: 'ref', scope: 'start', path: ['businessRule'] },
          maintainFeedback: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_maintain',
            path: ['output', 'feedback'],
          },
        },
        artifactBindings: [],
        outputSchema: [
          {
            key: 'batchId',
            type: 'string',
            required: true,
            description: '出库批次号',
            presentation: {
              label: '出库批次号',
              importance: 'detail',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              order: 10,
            },
          },
          {
            key: 'dataRevision',
            type: 'number',
            required: true,
            description: '出库数据版本号',
            presentation: { label: '出库数据版本号', visibility: 'technical' },
          },
          {
            key: 'totalShippedQty',
            type: 'number',
            required: true,
            description: '实发总数量',
            presentation: {
              label: '实发数量',
              format: 'number',
              unit: '件',
              importance: 'standard',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              order: 1,
            },
          },
          {
            key: 'totalBilledQty',
            type: 'number',
            required: true,
            description: '开票总数量',
            presentation: {
              label: '开票数量',
              format: 'number',
              unit: '件',
              importance: 'standard',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              order: 2,
            },
          },
          {
            key: 'totalAmount',
            type: 'number',
            required: true,
            description: '总金额',
            presentation: {
              label: '开票金额',
              format: 'currency',
              importance: 'hero',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              order: 2,
            },
          },
          {
            key: 'discrepancyRate',
            type: 'number',
            required: true,
            description: '数量差异率',
            presentation: {
              label: '最终差异率',
              format: 'percent',
              importance: 'hero',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              order: 1,
              thresholds: [
                { op: 'eq', value: 0, tone: 'success' },
                { op: 'gt', value: 0.05, tone: 'danger' },
                { op: 'gt', value: 0.02, tone: 'warning' },
                { op: 'lte', value: 0.02, tone: 'success' },
              ],
            },
          },
          {
            key: 'abnormalItems',
            type: 'array',
            required: true,
            description: '异常明细行',
            presentation: {
              label: '异常明细',
              importance: 'standard',
              visibility: 'business',
              surfaces: ['reading', 'compact', 'diagnostic'],
              emptyLabel: '0 条',
              order: 3,
              columns: [
                { key: 'sku', label: '商品编码', order: 1 },
                { key: 'shippedQty', label: '实发数量', format: 'number', unit: '件', order: 2 },
                { key: 'billedQty', label: '开票数量', format: 'number', unit: '件', order: 3 },
                { key: 'diffQty', label: '差异数量', format: 'number', unit: '件', order: 4 },
                { key: 'reason', label: '异常原因', order: 5 },
              ],
            },
          },
          { key: 'summary', type: 'string', required: true, description: '计算说明' },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 2,
            backoff: 'fixed',
            initialDelayMs: 500,
            retryOn: ['timeout', 'network'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_maintain',
      type: 'agent',
      label: '维护核验 Agent',
      config: {
        agentRef: {
          workbenchAgentId: 'maintenance-agent',
          displayName: '维护核验 Agent',
        },
        instructionTemplate: {
          kind: 'template',
          template:
            '请接收批次 {{nd_calc.output.batchId}}（数据版本 v{{nd_calc.output.dataRevision}}）的计算结果，对照业务规则「{{start.businessRule}}」执行核验与台账维护。\n计算摘要：{{nd_calc.output.summary}}\n差异率：{{nd_calc.output.discrepancyRate}}',
          refs: [
            {
              token: 'nd_calc.output.batchId',
              ref: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output', 'batchId'] },
            },
            {
              token: 'nd_calc.output.dataRevision',
              ref: {
                kind: 'ref',
                scope: 'node',
                sourceId: 'nd_calc',
                path: ['output', 'dataRevision'],
              },
            },
            {
              token: 'start.businessRule',
              ref: { kind: 'ref', scope: 'start', path: ['businessRule'] },
            },
            {
              token: 'nd_calc.output.summary',
              ref: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output', 'summary'] },
            },
            {
              token: 'nd_calc.output.discrepancyRate',
              ref: {
                kind: 'ref',
                scope: 'node',
                sourceId: 'nd_calc',
                path: ['output', 'discrepancyRate'],
              },
            },
          ],
        },
        inputBindings: {
          batchId: { kind: 'ref', scope: 'start', path: ['batchId'] },
          businessRule: { kind: 'ref', scope: 'start', path: ['businessRule'] },
          calcOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
        },
        artifactBindings: [
          { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['artifacts'] },
        ],
        outputSchema: [
          {
            key: 'passed',
            type: 'boolean',
            required: true,
            description: '是否核验通过',
            presentation: {
              label: '核验结论',
              surfaces: ['reading', 'diagnostic'],
              badges: {
                true: { label: '核验通过', tone: 'success' },
                false: { label: '需整改', tone: 'danger' },
              },
            },
          },
          { key: 'feedback', type: 'string', required: true, description: '维护意见与反馈' },
          {
            key: 'issues',
            type: 'array',
            required: true,
            description: '发现的异常项',
            presentation: {
              label: '核验异常项',
              importance: 'detail',
              visibility: 'business',
              surfaces: ['diagnostic'],
              emptyLabel: '0 条',
            },
          },
          {
            key: 'dataRevision',
            type: 'number',
            required: true,
            description: '核验的数据版本',
            presentation: { label: '核验的数据版本', visibility: 'technical' },
          },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 2,
            backoff: 'fixed',
            initialDelayMs: 500,
            retryOn: ['timeout', 'network'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'mutating',
        },
      },
    },
    {
      id: 'nd_cond',
      type: 'condition',
      label: '核验结果判断',
      config: {
        branches: [
          {
            id: 'passed',
            label: '核验通过',
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression: 'nd_maintain.output.passed = true',
            },
            priority: 1,
          },
          {
            id: 'rework',
            label: '未通过·重取重算',
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression:
                'nd_maintain.output.passed = false and (state.reworkCount = null or state.reworkCount < 2)',
            },
            priority: 2,
          },
        ],
        defaultBranchId: 'escalate',
      },
    },
    {
      id: 'nd_approval',
      type: 'agent',
      label: '发起审批 Agent',
      config: {
        agentRef: {
          workbenchAgentId: 'approval-agent',
          displayName: '发起审批 Agent',
        },
        instructionTemplate: {
          kind: 'template',
          template:
            '批次 {{nd_calc.output.batchId}}（v{{nd_calc.output.dataRevision}}）已通过维护核验（{{nd_maintain.output.feedback}}），请以幂等方式向审批系统发起正式审批单。',
          refs: [
            {
              token: 'nd_calc.output.batchId',
              ref: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output', 'batchId'] },
            },
            {
              token: 'nd_calc.output.dataRevision',
              ref: {
                kind: 'ref',
                scope: 'node',
                sourceId: 'nd_calc',
                path: ['output', 'dataRevision'],
              },
            },
            {
              token: 'nd_maintain.output.feedback',
              ref: {
                kind: 'ref',
                scope: 'node',
                sourceId: 'nd_maintain',
                path: ['output', 'feedback'],
              },
            },
          ],
        },
        inputBindings: {
          batchId: { kind: 'ref', scope: 'start', path: ['batchId'] },
          applicant: { kind: 'ref', scope: 'start', path: ['applicant'] },
          calcOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
          maintainOutput: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_maintain',
            path: ['output'],
          },
        },
        artifactBindings: [
          { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['artifacts'] },
          { kind: 'ref', scope: 'node', sourceId: 'nd_maintain', path: ['artifacts'] },
        ],
        outputSchema: [
          {
            key: 'approvalId',
            type: 'string',
            required: true,
            description: '审批单号',
            presentation: {
              label: '审批单号',
              importance: 'standard',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              entityType: 'approval',
              entityTitle: '出库差异核验审批单',
              entityStatusKey: 'status',
            },
          },
          {
            key: 'status',
            type: 'string',
            required: true,
            description: '审批状态',
            presentation: {
              label: '审批状态',
              importance: 'standard',
              visibility: 'business',
              surfaces: ['reading', 'diagnostic'],
              badges: {
                submitted: { label: '已提交', tone: 'info' },
                pending: { label: '待审批', tone: 'warning' },
                approved: { label: '已批准', tone: 'success' },
                rejected: { label: '已驳回', tone: 'danger' },
              },
            },
          },
          {
            key: 'idempotentReused',
            type: 'boolean',
            required: true,
            description: '是否幂等命中',
            presentation: { label: '是否幂等命中', visibility: 'technical' },
          },
          { key: 'summary', type: 'string', required: true, description: '审批摘要' },
        ],
        outputExtraction: 'native_json',
        sessionPolicy: {
          mode: 'new_per_attempt',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 2,
            backoff: 'fixed',
            initialDelayMs: 500,
            retryOn: ['timeout', 'network'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'external_action',
        },
      },
    },
    {
      id: 'nd_human_escalate',
      type: 'human',
      label: '超限人工介入处理',
      config: {
        interactionType: 'review_artifact',
        promptTemplate: {
          kind: 'template',
          template:
            '批次 {{nd_calc.output.batchId}} 已达到最大自动返工次数（{{state.reworkCount}} 次）仍未通过维护核验。最新反馈：{{nd_maintain.output.feedback}}。请人工介入处理并决定后续动作。',
          refs: [
            {
              token: 'nd_calc.output.batchId',
              ref: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output', 'batchId'] },
            },
            {
              token: 'state.reworkCount',
              ref: { kind: 'ref', scope: 'state', path: ['reworkCount'] },
            },
            {
              token: 'nd_maintain.output.feedback',
              ref: {
                kind: 'ref',
                scope: 'node',
                sourceId: 'nd_maintain',
                path: ['output', 'feedback'],
              },
            },
          ],
        },
        formSchema: [
          { key: 'decision', type: 'string', required: true, description: '人工处理结论' },
          { key: 'comment', type: 'string', required: false, description: '处理说明' },
        ],
        contextBindings: {
          calcOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
          maintainOutput: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_maintain',
            path: ['output'],
          },
        },
        timeoutSeconds: 86_400,
        timeoutAction: 'escalate',
      },
    },
    {
      id: 'nd_end',
      type: 'end',
      label: '流程结束',
      config: {
        outputs: [
          {
            key: 'calc',
            value: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
          },
          {
            key: 'maintain',
            value: { kind: 'ref', scope: 'node', sourceId: 'nd_maintain', path: ['output'] },
          },
          {
            key: 'approval',
            value: { kind: 'ref', scope: 'node', sourceId: 'nd_approval', path: ['output'] },
          },
        ],
        deliverArtifacts: [
          { kind: 'ref', scope: 'node', sourceId: 'nd_approval', path: ['artifacts'] },
        ],
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'nd_start', target: 'nd_calc' },
    { id: 'e2', source: 'nd_calc', target: 'nd_maintain' },
    { id: 'e3', source: 'nd_maintain', target: 'nd_cond' },
    {
      id: 'e4_passed',
      source: 'nd_cond',
      target: 'nd_approval',
      sourcePort: 'passed',
      label: '通过·发起审批',
    },
    {
      id: 'e5_rework',
      source: 'nd_cond',
      target: 'nd_calc',
      sourcePort: 'rework',
      label: '不通过·重取重算',
      isRework: true,
      maxReworkCount: 2,
    },
    {
      id: 'e6_escalate',
      source: 'nd_cond',
      target: 'nd_human_escalate',
      sourcePort: 'escalate',
      label: '超限·人工介入',
    },
    { id: 'e7_approve_end', source: 'nd_approval', target: 'nd_end' },
    { id: 'e8_human_end', source: 'nd_human_escalate', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_calc: { x: 340, y: 200 },
    nd_maintain: { x: 640, y: 200 },
    nd_cond: { x: 940, y: 200 },
    nd_approval: { x: 1240, y: 100 },
    nd_human_escalate: { x: 1240, y: 310 },
    nd_end: { x: 1540, y: 200 },
  },
};
