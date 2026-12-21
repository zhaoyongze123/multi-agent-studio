import type { Meta, StoryObj } from '@storybook/react-vite';
import { ToolActivityGroup, ToolCallCard, type UnifiedToolCallItem } from './ToolCallCard.tsx';

const SAMPLE_TOOLS: UnifiedToolCallItem[] = [
  {
    callId: 'c1',
    toolName: 'get_workflow_node_detail',
    status: 'completed',
    summary: '已读取节点执行明细',
    durationMs: 140,
    args: { nodeId: 'nd_calc' },
    result: { status: 'succeeded', attempt: 2 },
  },
  {
    callId: 'c2',
    toolName: 'get_workflow_result',
    status: 'completed',
    summary: '差异率 0.00%，核验通过',
    durationMs: 85,
    result: { discrepancyRate: 0 },
  },
];

const meta: Meta<typeof ToolCallCard> = {
  title: 'AI Elements/ToolActivity',
  component: ToolCallCard,
};

export default meta;
type Story = StoryObj<typeof ToolCallCard>;

export const InlineSingle: Story = {
  render: () => (
    <div className="max-w-xl p-4">
      <ToolCallCard tool={SAMPLE_TOOLS[0]!} mode="business" variant="inline" />
    </div>
  ),
};

export const InlineActivityGroup: Story = {
  render: () => (
    <div className="max-w-xl p-4">
      <ToolActivityGroup tools={SAMPLE_TOOLS} mode="business" />
    </div>
  ),
};

export const DiagnosticCard: Story = {
  render: () => (
    <div className="max-w-xl p-4">
      <ToolCallCard tool={SAMPLE_TOOLS[0]!} mode="diagnostic" variant="card" />
    </div>
  ),
};
