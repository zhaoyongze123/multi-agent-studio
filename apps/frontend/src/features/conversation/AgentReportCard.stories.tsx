import type { Meta, StoryObj } from '@storybook/react-vite';
import { AgentReportCardView } from './AgentReportCard';

const meta: Meta<typeof AgentReportCardView> = {
  title: 'Conversation/AgentReportCard',
  component: AgentReportCardView,
};

export default meta;
type Story = StoryObj<typeof AgentReportCardView>;

export const RunningCollaboration: Story = {
  args: {
    runId: 'run_demo_1',
    selectedNodeId: 'nd_calc',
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
      artifacts: [],
    },
    onSelectNode: () => {},
    onOpenTopology: () => {},
  },
};
