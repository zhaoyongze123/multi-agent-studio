import type { WorkflowDSL } from '../schema.js';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from './outbound-calc-workflow.js';

/**
 * 预置流程 2：多智能体需求评审与方案设计流程
 * Start -> 需求分析 Agent -> 架构设计 Agent -> 质量评审 Agent -> 条件分支（未通过返工/通过汇总）-> End
 */
export const REQUIREMENT_REVIEW_WORKFLOW_PRESET: WorkflowDSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_requirement_review_design',
  meta: {
    name: '多智能体需求评审与方案设计流程',
    description:
      '需求分析、架构设计、独立质量评审与返工迭代的研发协作流程，全部节点接入 DeepSeek 模型。',
    category: '研发协作',
    tags: ['DeepSeek', '需求分析', '架构设计', '质量评审', '循环返工'],
  },
  inputs: [
    {
      key: 'requirement',
      type: 'string',
      required: true,
      description: '业务需求背景与目标描述',
    },
    {
      key: 'constraints',
      type: 'string',
      required: false,
      description: '技术约束、工期或合规要求',
    },
  ],
  outputs: [
    {
      key: 'analystResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_analyst', path: ['output'] },
      presentation: { label: '需求拆解结论', component: 'summary' },
    },
    {
      key: 'architectResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_architect', path: ['output'] },
      presentation: { label: '架构设计方案', component: 'summary' },
    },
    {
      key: 'finalDelivery',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_finalize', path: ['output'] },
      presentation: { label: '最终交付方案', component: 'summary' },
    },
  ],
  flowStateSchema: [],
  nodes: [
    {
      id: 'nd_start',
      type: 'start',
      label: '提交研发需求',
      config: {
        trigger: 'chat',
        inputs: [
          { key: 'requirement', type: 'string', required: true, description: '业务需求背景与目标' },
          { key: 'constraints', type: 'string', required: false, description: '技术或合规约束' },
        ],
      },
    },
    {
      id: 'nd_analyst',
      type: 'agent',
      label: '需求分析 Agent',
      config: {
        agentRef: { workbenchAgentId: 'requirement-analyst-agent', displayName: '需求分析 Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '请拆解以下业务需求：{{start.requirement}}；附加约束：{{start.constraints}}',
          refs: [
            {
              token: '{{start.requirement}}',
              ref: { kind: 'ref', scope: 'start', path: ['requirement'] },
            },
            {
              token: '{{start.constraints}}',
              ref: { kind: 'ref', scope: 'start', path: ['constraints'] },
            },
          ],
        },
        inputBindings: {
          requirement: { kind: 'ref', scope: 'start', path: ['requirement'] },
          constraints: { kind: 'ref', scope: 'start', path: ['constraints'] },
        },
        artifactBindings: [],
        outputSchema: [],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_architect',
      type: 'agent',
      label: '架构设计 Agent',
      config: {
        agentRef: { workbenchAgentId: 'solution-architect-agent', displayName: '架构设计 Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '基于需求分析输出与历史评审意见（如有）设计系统架构方案。',
          refs: [],
        },
        inputBindings: {
          analystOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_analyst', path: ['output'] },
          reviewFeedback: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_qa',
            path: ['output', 'summary'],
          },
        },
        artifactBindings: [],
        outputSchema: [],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_qa',
      type: 'agent',
      label: '质量评审 Agent',
      config: {
        agentRef: { workbenchAgentId: 'qa-reviewer-agent', displayName: '质量评审 Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '请独立评审架构设计方案的完整性、可落地性与异常处理。',
          refs: [],
        },
        inputBindings: {
          requirement: { kind: 'ref', scope: 'start', path: ['requirement'] },
          architectOutput: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_architect',
            path: ['output'],
          },
        },
        artifactBindings: [],
        outputSchema: [
          {
            key: 'passed',
            type: 'boolean',
            required: true,
            description: '评审结论',
            presentation: {
              label: '评审结论',
              surfaces: ['reading', 'diagnostic'],
              badges: {
                true: { label: '评审通过', tone: 'success' },
                false: { label: '未通过 · 需返工', tone: 'danger' },
              },
            },
          },
          {
            key: 'qualityScore',
            type: 'number',
            required: false,
            description: '架构质量评分',
            presentation: {
              label: '架构质量评分',
              format: 'number',
              unit: '分',
              importance: 'hero',
              surfaces: ['reading', 'diagnostic'],
              order: 1,
              thresholds: [
                { op: 'gte', value: 85, tone: 'success' },
                { op: 'gte', value: 70, tone: 'warning' },
                { op: 'lt', value: 70, tone: 'danger' },
              ],
            },
          },
          {
            key: 'riskCount',
            type: 'number',
            required: false,
            description: '高优风险项数量',
            presentation: {
              label: '待闭环风险',
              format: 'number',
              unit: '项',
              importance: 'standard',
              surfaces: ['reading', 'diagnostic'],
              order: 2,
              thresholds: [
                { op: 'eq', value: 0, tone: 'success' },
                { op: 'gt', value: 0, tone: 'warning' },
              ],
            },
          },
          {
            key: 'findings',
            type: 'array',
            required: false,
            description: '评审发现项列表',
            presentation: {
              label: '评审发现项',
              importance: 'standard',
              surfaces: ['reading', 'compact', 'diagnostic'],
              emptyLabel: '0 项',
              columns: [
                { key: 'area', label: '模块域', order: 1 },
                { key: 'severity', label: '等级', order: 2 },
                { key: 'detail', label: '改进建议', order: 3 },
              ],
            },
          },
        ],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_review_gate',
      type: 'condition',
      label: '质量评审门禁',
      config: {
        branches: [
          {
            id: 'br_pass',
            label: '评审通过',
            priority: 1,
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression: 'nd_qa.output.passed = true',
            },
          },
          {
            id: 'br_rework',
            label: '未通过·重设方案',
            priority: 2,
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression: 'nd_qa.output.passed = false',
            },
          },
        ],
        // 评审条件异常或缺失时默认走返工，避免未经质量评审直接交付。
        defaultBranchId: 'br_rework',
      },
    },
    {
      id: 'nd_finalize',
      type: 'agent',
      label: 'DeepSeek 通用智能体',
      config: {
        agentRef: { workbenchAgentId: 'deepseek-chat-agent', displayName: 'DeepSeek 通用智能体' },
        instructionTemplate: {
          kind: 'template',
          template: '请汇总需求拆解、架构方案与质量评审结论，输出最终可执行交付报告。',
          refs: [],
        },
        inputBindings: {
          analystOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_analyst', path: ['output'] },
          architectOutput: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_architect',
            path: ['output'],
          },
          qaOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_qa', path: ['output'] },
        },
        artifactBindings: [],
        outputSchema: [
          {
            key: 'reviewRecordId',
            type: 'string',
            required: false,
            description: '评审归档编号',
            presentation: {
              label: '评审单号',
              importance: 'standard',
              surfaces: ['reading', 'diagnostic'],
              entityType: 'review_record',
              entityTitle: '研发架构方案评审单',
              entityStatusKey: 'status',
            },
          },
          {
            key: 'status',
            type: 'string',
            required: false,
            description: '评审归档状态',
            presentation: {
              label: '归档状态',
              importance: 'standard',
              surfaces: ['reading', 'diagnostic'],
              badges: {
                approved: { label: '已定稿', tone: 'success' },
                ready: { label: '可实施', tone: 'info' },
                rework: { label: '待修订', tone: 'warning' },
              },
            },
          },
          {
            key: 'estimatedEffortDays',
            type: 'number',
            required: false,
            description: '预计研发人天',
            presentation: {
              label: '预计研发工期',
              format: 'number',
              unit: '人天',
              importance: 'hero',
              surfaces: ['reading', 'diagnostic'],
              order: 2,
            },
          },
          {
            key: 'milestones',
            type: 'array',
            required: false,
            description: '实施里程碑',
            presentation: {
              label: '实施里程碑',
              importance: 'standard',
              surfaces: ['reading', 'diagnostic'],
              columns: [
                { key: 'phase', label: '阶段', order: 1 },
                { key: 'deliverable', label: '交付物', order: 2 },
                { key: 'owner', label: '负责角色', order: 3 },
              ],
            },
          },
        ],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_end',
      type: 'end',
      label: '方案交付完成',
      config: {
        outputs: [
          {
            key: 'finalDelivery',
            value: { kind: 'ref', scope: 'node', sourceId: 'nd_finalize', path: ['output'] },
          },
        ],
        deliverArtifacts: [],
      },
    },
  ],
  edges: [
    { id: 'e_rr_1', source: 'nd_start', target: 'nd_analyst' },
    { id: 'e_rr_2', source: 'nd_analyst', target: 'nd_architect' },
    { id: 'e_rr_3', source: 'nd_architect', target: 'nd_qa' },
    { id: 'e_rr_4', source: 'nd_qa', target: 'nd_review_gate' },
    {
      id: 'e_rr_pass',
      source: 'nd_review_gate',
      target: 'nd_finalize',
      sourcePort: 'br_pass',
      label: '评审通过',
    },
    {
      id: 'e_rr_rework',
      source: 'nd_review_gate',
      target: 'nd_architect',
      sourcePort: 'br_rework',
      label: '未通过·重设',
      isRework: true,
      maxReworkCount: 2,
    },
    { id: 'e_rr_5', source: 'nd_finalize', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_analyst: { x: 320, y: 200 },
    nd_architect: { x: 580, y: 200 },
    nd_qa: { x: 840, y: 200 },
    nd_review_gate: { x: 1100, y: 200 },
    nd_finalize: { x: 1380, y: 120 },
    nd_end: { x: 1640, y: 120 },
  },
};

/**
 * 预置流程 3：企业经营数据分析与决策简报流程
 * Start -> 数据计算 Agent -> 风控合规核验 Agent -> 经营决策简报 Agent -> 风险门禁（高风险人工复核 / 低风险直接交付）-> End
 */
export const BUSINESS_INSIGHT_WORKFLOW_PRESET: WorkflowDSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_business_insight_brief',
  meta: {
    name: '企业经营数据分析与决策简报流程',
    description:
      '融合真实出库核算、DeepSeek 风控合规稽核与管理层经营决策简报生成，支持高风险人工复核门禁。',
    category: '经营分析',
    tags: ['DeepSeek', '经营分析', '风控合规', '决策简报', '人工复核'],
  },
  inputs: [
    {
      key: 'batchId',
      type: 'string',
      required: true,
      description: '分析批次编号（如 BATCH-2026-001）',
    },
    {
      key: 'focusMetric',
      type: 'string',
      required: false,
      description: '重点关注经营指标（如 差异率与毛利风险）',
    },
  ],
  outputs: [
    {
      key: 'calcResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
      presentation: { label: '出库核算指标', component: 'metric' },
    },
    {
      key: 'riskResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_risk', path: ['output'] },
      presentation: { label: '风控合规结论', component: 'summary' },
    },
    {
      key: 'briefResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_brief', path: ['output'] },
      presentation: { label: '管理层决策简报', component: 'summary' },
    },
  ],
  flowStateSchema: [],
  nodes: [
    {
      id: 'nd_start',
      type: 'start',
      label: '发起经营分析',
      config: {
        trigger: 'chat',
        inputs: [
          { key: 'batchId', type: 'string', required: true, description: '出库批次编号' },
          { key: 'focusMetric', type: 'string', required: false, description: '关注维度' },
        ],
      },
    },
    {
      id: 'nd_calc',
      type: 'agent',
      label: '数据计算 Agent',
      config: {
        agentRef: { workbenchAgentId: 'data-calculation-agent', displayName: '数据计算 Agent' },
        instructionTemplate: {
          kind: 'template',
          template:
            '核算批次 {{start.batchId}} 实发、开票与差异指标，重点关注：{{start.focusMetric}}',
          refs: [
            { token: '{{start.batchId}}', ref: { kind: 'ref', scope: 'start', path: ['batchId'] } },
            {
              token: '{{start.focusMetric}}',
              ref: { kind: 'ref', scope: 'start', path: ['focusMetric'] },
            },
          ],
        },
        inputBindings: {
          batchId: { kind: 'ref', scope: 'start', path: ['batchId'] },
        },
        artifactBindings: [],
        outputSchema: [],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_risk',
      type: 'agent',
      label: '风控合规核验 Agent',
      config: {
        agentRef: { workbenchAgentId: 'risk-compliance-agent', displayName: '风控合规核验 Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '请对上游出库核算指标进行风控合规评估并输出 riskLevel。',
          refs: [],
        },
        inputBindings: {
          calcOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
        },
        artifactBindings: [],
        outputSchema: [
          {
            key: 'riskLevel',
            type: 'string',
            required: true,
            description: '风险等级',
            presentation: {
              label: '风险等级',
              surfaces: ['reading', 'diagnostic'],
              badges: {
                high: { label: '高风险 · 需要人工复核', tone: 'danger' },
                medium: { label: '中风险 · 需关注', tone: 'warning' },
                low: { label: '低风险', tone: 'success' },
              },
            },
          },
          {
            key: 'complianceScore',
            type: 'number',
            required: false,
            description: '合规健康度评分',
            presentation: {
              label: '合规健康度',
              format: 'number',
              unit: '分',
              importance: 'hero',
              surfaces: ['reading', 'diagnostic'],
              order: 1,
              thresholds: [
                { op: 'gte', value: 85, tone: 'success' },
                { op: 'gte', value: 60, tone: 'warning' },
                { op: 'lt', value: 60, tone: 'danger' },
              ],
            },
          },
          {
            key: 'riskAlerts',
            type: 'array',
            required: false,
            description: '风控预警明细',
            presentation: {
              label: '风控预警项',
              importance: 'standard',
              surfaces: ['reading', 'compact', 'diagnostic'],
              emptyLabel: '0 项',
              columns: [
                { key: 'code', label: '规则编码', order: 1 },
                { key: 'severity', label: '风险级别', order: 2 },
                { key: 'message', label: '风险说明', order: 3 },
              ],
            },
          },
        ],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_brief',
      type: 'agent',
      label: '经营决策简报 Agent',
      config: {
        agentRef: { workbenchAgentId: 'executive-brief-agent', displayName: '经营决策简报 Agent' },
        instructionTemplate: {
          kind: 'template',
          template: '综合出库核算指标与风控核验结论，生成管理层决策简报。',
          refs: [],
        },
        inputBindings: {
          calcOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_calc', path: ['output'] },
          riskOutput: { kind: 'ref', scope: 'node', sourceId: 'nd_risk', path: ['output'] },
        },
        artifactBindings: [],
        outputSchema: [
          {
            key: 'briefId',
            type: 'string',
            required: false,
            description: '决策简报编号',
            presentation: {
              label: '简报编号',
              importance: 'standard',
              surfaces: ['reading', 'diagnostic'],
              entityType: 'brief_report',
              entityTitle: '经营分析决策简报',
              entityStatusKey: 'status',
            },
          },
          {
            key: 'status',
            type: 'string',
            required: false,
            description: '简报状态',
            presentation: {
              label: '签收状态',
              importance: 'standard',
              surfaces: ['reading', 'diagnostic'],
              badges: {
                published: { label: '已生成', tone: 'success' },
                pending_review: { label: '待人工复核', tone: 'warning' },
              },
            },
          },
          {
            key: 'estimatedImpactAmount',
            type: 'number',
            required: false,
            description: '预估经营影响金额',
            presentation: {
              label: '影响金额',
              format: 'currency',
              importance: 'hero',
              surfaces: ['reading', 'diagnostic'],
              order: 2,
            },
          },
        ],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 1000,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_risk_gate',
      type: 'condition',
      label: '风险等级分流',
      config: {
        branches: [
          {
            id: 'br_high_risk',
            label: '高风险·人工复核',
            priority: 1,
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression: 'nd_risk.output.riskLevel = "high"',
            },
          },
          {
            id: 'br_normal',
            label: '常规·直接交付',
            priority: 2,
            condition: {
              kind: 'expr',
              lang: 'feel',
              expression: 'nd_risk.output.riskLevel != "high"',
            },
          },
        ],
        // 条件求值异常时默认进入人工复核，避免高风险批次被常规交付绕过。
        defaultBranchId: 'br_high_risk',
      },
    },
    {
      id: 'nd_human_review',
      type: 'human',
      label: '高风险人工复核',
      config: {
        interactionType: 'approve',
        promptTemplate: {
          kind: 'literal',
          value: '风控 Agent 识别到高风险异常，请业务负责人确认是否签收简报。',
        },
        formSchema: [
          { key: 'approved', type: 'boolean', required: true, description: '确认签收' },
          { key: 'remark', type: 'string', required: false, description: '复核批注' },
        ],
        contextBindings: {},
        timeoutSeconds: 86_400,
        timeoutAction: 'escalate',
      },
    },
    {
      id: 'nd_end',
      type: 'end',
      label: '简报交付归档',
      config: {
        outputs: [
          {
            key: 'briefResult',
            value: { kind: 'ref', scope: 'node', sourceId: 'nd_brief', path: ['output'] },
          },
        ],
        deliverArtifacts: [],
      },
    },
  ],
  edges: [
    { id: 'e_bi_1', source: 'nd_start', target: 'nd_calc' },
    { id: 'e_bi_2', source: 'nd_calc', target: 'nd_risk' },
    { id: 'e_bi_3', source: 'nd_risk', target: 'nd_brief' },
    { id: 'e_bi_4', source: 'nd_brief', target: 'nd_risk_gate' },
    {
      id: 'e_bi_high',
      source: 'nd_risk_gate',
      target: 'nd_human_review',
      sourcePort: 'br_high_risk',
      label: '高风险·人工复核',
    },
    {
      id: 'e_bi_normal',
      source: 'nd_risk_gate',
      target: 'nd_end',
      sourcePort: 'br_normal',
      label: '常规·直接交付',
    },
    { id: 'e_bi_5', source: 'nd_human_review', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_calc: { x: 320, y: 200 },
    nd_risk: { x: 580, y: 200 },
    nd_brief: { x: 840, y: 200 },
    nd_risk_gate: { x: 1100, y: 200 },
    nd_human_review: { x: 1380, y: 310 },
    nd_end: { x: 1660, y: 200 },
  },
};

export interface PresetAppSeed {
  appId: string;
  name: string;
  description: string;
  icon: string;
  versionId: string;
  workflow: WorkflowDSL;
}

export const ALL_PRESET_APP_SEEDS: PresetAppSeed[] = [
  {
    appId: 'app_outbound_calc',
    name: '出库数据计算与维护助手',
    description: '面向业务用户的多智能体协作应用：自动取数计算、独立维护核验、循环返工与审批发起。',
    icon: 'calculator',
    versionId: 'ver_outbound_calc_v1',
    workflow: OUTBOUND_CALC_WORKFLOW_PRESET,
  },
  {
    appId: 'app_requirement_review',
    name: '研发方案评审与架构助手',
    description: '多智能体需求拆解、架构设计、独立质量评审与 DeepSeek 最终方案交付工作台。',
    icon: 'layers',
    versionId: 'ver_requirement_review_v1',
    workflow: REQUIREMENT_REVIEW_WORKFLOW_PRESET,
  },
  {
    appId: 'app_business_insight',
    name: '经营数据分析与决策简报助手',
    description: '打通出库数据核算、风控合规评估与管理层决策简报生成，支持高风险人工复核。',
    icon: 'bar-chart-3',
    versionId: 'ver_business_insight_v1',
    workflow: BUSINESS_INSIGHT_WORKFLOW_PRESET,
  },
];
