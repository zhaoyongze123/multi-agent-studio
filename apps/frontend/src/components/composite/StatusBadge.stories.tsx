import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusBadge } from './StatusBadge.tsx';

const meta: Meta<typeof StatusBadge> = {
  title: 'Composite/StatusBadge',
  component: StatusBadge,
};

export default meta;
type Story = StoryObj<typeof StatusBadge>;

export const AllStates: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <StatusBadge status="draft" />
      <StatusBadge status="published" />
      <StatusBadge status="pending" />
      <StatusBadge status="queued" />
      <StatusBadge status="running" />
      <StatusBadge status="retrying" />
      <StatusBadge status="waiting_human" />
      <StatusBadge status="completed" />
      <StatusBadge status="failed" />
      <StatusBadge status="connected" />
      <StatusBadge status="reconnecting" />
      <StatusBadge status="disconnected" />
    </div>
  ),
};
