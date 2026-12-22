import type { Meta, StoryObj } from '@storybook/react-vite';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  BUSINESS_INSIGHT_WORKFLOW_PRESET as BUSINESS_INSIGHT_FIXTURE,
  REQUIREMENT_REVIEW_WORKFLOW_PRESET as REQUIREMENT_REVIEW_FIXTURE,
} from '../../../../../tests/fixtures/workflow-presets/enterprise-presets.mjs';
import { AgentReportCardView } from './AgentReportCard';

// Storybook 展示专用测试 Fixture（独立于生产包与真实系统资产）
const BUSINESS_INSIGHT_WORKFLOW_PRESET = BUSINESS_INSIGHT_FIXTURE as unknown as WorkflowDSL;
const REQUIREMENT_REVIEW_WORKFLOW_PRESET = REQUIREMENT_REVIEW_FIXTURE as unknown as WorkflowDSL;

const meta: Meta<typeof AgentReportCardView> = {
  title: 'Conversation/AgentReportCard',
  component: AgentReportCardView,
};

export default meta;
type Story = StoryObj<typeof AgentReportCardView>;

export const RunningCollaboration: Story = {
  args: {
    runId: 'run_demo_1',
    dsl: null,
    snapshot: {
      runId: 'run_demo_1',
      workflowId: 'wf_outbound_calc_maintenance',
      workflowVersionId: 'ver_outbound_calc_v1',
      status: 'running',
      appliedSeq: 4,
      nodes: {
        nd_calc: {
          nodeId: 'nd_calc',
          status: 'succeeded',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'succeeded',
              streamingText: '已完成出库批次汇总计算',
              output: { summary: '批次 BATCH-2026-001 合计 128 笔出库单，差异率为 0%' },
              toolCalls: [],
              artifacts: [],
              startedAt: new Date().toISOString(),
            },
          ],
          lastUpdatedAt: new Date().toISOString(),
        },
        nd_maint: {
          nodeId: 'nd_maint',
          status: 'running',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'running',
              streamingText: '正在核验维护规则...',
              toolCalls: [],
              artifacts: [],
              startedAt: new Date().toISOString(),
            },
          ],
          lastUpdatedAt: new Date().toISOString(),
        },
      },
      edges: {},
      artifacts: [
        {
          artifactId: 'art_1',
          runId: 'run_demo_1',
          nodeId: 'nd_calc',
          attempt: 1,
          name: 'calc-report.md',
          mimeType: 'text/markdown',
          sizeBytes: 512,
          version: 1,
        },
      ],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

const now = '2026-12-18T10:00:00.000Z';
const structuredRiskOutput = {
  summary: '高风险 · 需要人工复核：批次 BATCH-2026-001 差异率超过 2% 阈值。',
  riskLevel: 'high',
  discrepancyRate: 0.0625,
  threshold: 0.02,
  anomalyRows: 1,
};

export const StructuredRiskResultNoDuplicate: Story = {
  args: {
    runId: 'run_risk_demo',
    applicationName: '经营数据分析与决策简报助手',
    dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_risk_demo',
      workflowId: BUSINESS_INSIGHT_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_business_insight_v1',
      status: 'waiting_human',
      appliedSeq: 12,
      startedAt: now,
      nodes: {
        nd_risk: {
          nodeId: 'nd_risk',
          status: 'succeeded',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'succeeded',
              durationMs: 1400,
              streamingText: JSON.stringify(structuredRiskOutput),
              output: structuredRiskOutput,
              toolCalls: [],
              artifacts: [],
              startedAt: now,
              finishedAt: now,
            },
          ],
        },
      },
      edges: {},
      artifacts: [],
    },
    pendingHumanTasks: [
      {
        taskId: 'ht_risk_1',
        runId: 'run_risk_demo',
        nodeId: 'nd_human_review',
        nodeLabel: '高风险人工复核',
        attempt: 1,
        status: 'pending',
        prompt: '风控 Agent 识别到高风险异常，请业务负责人确认是否签收简报。',
        formSchema: [
          { key: 'approved', type: 'boolean', required: true, description: '确认签收' },
          { key: 'remark', type: 'string', required: false, description: '复核批注' },
        ],
        context: {},
        createdAt: now,
      },
    ],
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

export const ParallelAgentsRunning: Story = {
  args: {
    runId: 'run_parallel_demo',
    dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_parallel_demo',
      workflowId: BUSINESS_INSIGHT_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_business_insight_v1',
      status: 'running',
      appliedSeq: 5,
      startedAt: now,
      nodes: {
        nd_calc: {
          nodeId: 'nd_calc',
          status: 'running',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'running',
              streamingText: '正在汇总 128 笔出库单并计算差异率…',
              toolCalls: [
                {
                  callId: 'tc_1',
                  toolName: 'query_outbound_batches',
                  status: 'completed',
                  startedAt: now,
                  finishedAt: now,
                  summary: '获取 128 条出库记录',
                },
              ],
              artifacts: [],
              startedAt: now,
            },
          ],
        },
        nd_risk: {
          nodeId: 'nd_risk',
          status: 'running',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'running',
              streamingText: '正在核验开票差异与操作权限…',
              toolCalls: [],
              artifacts: [],
              startedAt: now,
            },
          ],
        },
      },
      edges: {},
      artifacts: [],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

export const LongStreamingReport: Story = {
  args: {
    runId: 'run_long_report',
    dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_long_report',
      workflowId: BUSINESS_INSIGHT_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_business_insight_v1',
      status: 'running',
      appliedSeq: 8,
      startedAt: now,
      nodes: {
        nd_brief: {
          nodeId: 'nd_brief',
          status: 'running',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'running',
              streamingText: `## 经营决策简报

批次 **BATCH-2026-001** 已完成出库、开票与风控核验。整体差异率 6.25%，高于 2% 阈值，建议暂缓结账并进入人工复核。

| 指标 | 实发 | 开票 | 差异率 |
| --- | --- | --- | --- |
| SKU-A02 | 320 | 300 | 6.25% |

### 处理建议

1. 暂缓结账，核查出库单、开票记录与合同条款。
2. 针对 SKU-A02 完成整改后重新复核。
3. 复核通过后归档并向业务负责人汇报。`,
              toolCalls: [],
              artifacts: [],
              startedAt: now,
            },
          ],
        },
      },
      edges: {},
      artifacts: [],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

export const FailedExecution: Story = {
  args: {
    runId: 'run_failed_demo',
    dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_failed_demo',
      workflowId: BUSINESS_INSIGHT_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_business_insight_v1',
      status: 'failed',
      appliedSeq: 3,
      startedAt: now,
      finishedAt: now,
      error: '风控合规核验 Agent 执行失败：模型输出未正常完成',
      nodes: {
        nd_risk: {
          nodeId: 'nd_risk',
          status: 'failed',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'failed',
              streamingText: '',
              toolCalls: [],
              artifacts: [],
              startedAt: now,
              finishedAt: now,
              error: '模型输出未正常完成',
            },
          ],
        },
      },
      edges: {},
      artifacts: [],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

export const ReworkAttempts: Story = {
  args: {
    runId: 'run_rework_demo',
    dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_rework_demo',
      workflowId: BUSINESS_INSIGHT_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_business_insight_v1',
      status: 'running',
      appliedSeq: 9,
      startedAt: now,
      nodes: {
        nd_risk: {
          nodeId: 'nd_risk',
          status: 'running',
          currentAttempt: 2,
          attempts: [
            {
              attempt: 1,
              status: 'succeeded',
              durationMs: 1100,
              streamingText: '首轮核验完成，差异率 6.25%。',
              output: { summary: '首轮核验：高风险，需要人工复核', riskLevel: 'high' },
              toolCalls: [],
              artifacts: [],
              startedAt: now,
              finishedAt: now,
            },
            {
              attempt: 2,
              status: 'running',
              streamingText: '正在进行第 2 轮复核…',
              toolCalls: [],
              artifacts: [],
              startedAt: now,
            },
          ],
        },
      },
      edges: {
        e_bi_high: { edgeId: 'e_bi_high', traversedCount: 1, active: false },
      },
      artifacts: [],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

export const RunningManyToolsOrderPreserved: Story = {
  args: {
    runId: 'run_many_tools',
    dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_many_tools',
      workflowId: BUSINESS_INSIGHT_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_business_insight_v1',
      status: 'running',
      appliedSeq: 10,
      startedAt: now,
      nodes: {
        nd_calc: {
          nodeId: 'nd_calc',
          status: 'running',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'running',
              streamingText: '正在按步骤核对出库单、开票台账并交叉比对异常批次…',
              toolCalls: [
                {
                  callId: 'tc_1',
                  toolName: 'query_outbound_batch_detail',
                  status: 'completed',
                  startedAt: now,
                  finishedAt: now,
                  durationMs: 210,
                  summary: '拉取 1,200 件出库单',
                },
                {
                  callId: 'tc_2',
                  toolName: 'query_billing_ledger',
                  status: 'completed',
                  startedAt: now,
                  finishedAt: now,
                  durationMs: 180,
                  summary: '拉取开票台账',
                },
                {
                  callId: 'tc_3',
                  toolName: 'reconcile_sku_diff',
                  status: 'completed',
                  startedAt: now,
                  finishedAt: now,
                  durationMs: 140,
                  summary: '识别 1 条 SKU 差异',
                },
                {
                  callId: 'tc_4',
                  toolName: 'verify_tax_invoice_sync',
                  status: 'running',
                  startedAt: now,
                  summary: '正在核验税务开票同步状态',
                },
              ],
              artifacts: [],
              startedAt: now,
            },
          ],
        },
      },
      edges: {},
      artifacts: [],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

export const CrossWorkflowRequirementReview: Story = {
  args: {
    runId: 'run_req_review',
    applicationName: '研发方案评审与架构助手',
    dsl: REQUIREMENT_REVIEW_WORKFLOW_PRESET,
    snapshot: {
      runId: 'run_req_review',
      workflowId: REQUIREMENT_REVIEW_WORKFLOW_PRESET.workflowId,
      workflowVersionId: 'ver_requirement_review_v1',
      status: 'completed',
      appliedSeq: 18,
      startedAt: now,
      finishedAt: now,
      output: {
        finalDelivery: {
          reviewRecordId: 'REV-2026-4012',
          status: 'approved',
          qualityScore: 92,
          estimatedEffortDays: 14,
          riskCount: 1,
          milestones: [
            { phase: 'M1 核心契约', deliverable: '领域模型与接口契约', owner: '后端负责人' },
            { phase: 'M2 联调验收', deliverable: '端到端冒烟与压测报告', owner: '质量工程团队' },
          ],
          summary: '最终研发架构方案已汇总定稿（REV-2026-4012），预计工期 14 人天。',
        },
      },
      nodes: {
        nd_qa: {
          nodeId: 'nd_qa',
          status: 'succeeded',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'succeeded',
              durationMs: 820,
              streamingText: '架构评审完成：质量评分 92 分，发现 1 项低优改进建议。',
              output: {
                passed: true,
                qualityScore: 92,
                riskCount: 1,
                findings: [
                  { area: '事件幂等层', severity: '低', detail: '补充幂等键 TTL 归档策略' },
                ],
                summary: '架构评审通过',
              },
              toolCalls: [],
              artifacts: [],
              startedAt: now,
              finishedAt: now,
            },
          ],
        },
      },
      edges: {},
      artifacts: [],
    },
    onInspectNode: () => {},
    onSelectArtifact: () => {},
    onOpenTopology: () => {},
  },
};

