import type { Meta, StoryObj } from '@storybook/react-vite';
import { Plus } from 'lucide-react';
import { Button } from '../ui/button.tsx';
import { PageHeader } from './PageHeader.tsx';
import { StatusBadge } from './StatusBadge.tsx';

const meta: Meta<typeof PageHeader> = {
  title: 'Composite/PageHeader',
  component: PageHeader,
};

export default meta;
type Story = StoryObj<typeof PageHeader>;

export const Default: Story = {
  args: {
    title: '流程中心',
    badge: <StatusBadge status="published" />,
    actions: (
      <Button size="sm">
        <Plus className="h-3.5 w-3.5" /> 新建流程
      </Button>
    ),
  },
};
