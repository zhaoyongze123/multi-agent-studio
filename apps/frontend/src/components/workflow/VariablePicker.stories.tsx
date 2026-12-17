import type { Meta, StoryObj } from '@storybook/react-vite';
import { VariablePicker } from './VariablePicker.tsx';

const meta: Meta<typeof VariablePicker> = {
  title: 'Workflow/VariablePicker',
  component: VariablePicker,
};

export default meta;
type Story = StoryObj<typeof VariablePicker>;

export const Default: Story = {
  args: {
    variables: [
      {
        token: 'start.batchId',
        label: '出库批次号',
        scope: 'start',
        path: ['batchId'],
        type: 'string',
        description: '出库批次号',
      },
      {
        token: 'nd_calc.output.totalAmount',
        label: '计算汇总金额',
        scope: 'node',
        sourceId: 'nd_calc',
        path: ['output', 'totalAmount'],
        type: 'number',
        description: '计算汇总金额',
      },
    ],
    onSelect: () => {},
  },
};
