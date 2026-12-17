import type { Meta, StoryObj } from '@storybook/react-vite';
import { HumanTaskForm } from './HumanTaskForm.tsx';

const meta: Meta<typeof HumanTaskForm> = {
  title: 'Composite/HumanTaskForm',
  component: HumanTaskForm,
};

export default meta;
type Story = StoryObj<typeof HumanTaskForm>;

export const Default: Story = {
  args: {
    task: {
      taskId: 'task_demo_1',
      runId: 'run_demo_1',
      nodeId: 'nd_human_1',
      nodeLabel: '人工确认',
      attempt: 1,
      status: 'pending',
      prompt: '返工次数已达上限，请人工核对出库批次数据后决定是否放行。',
      formSchema: [
        { key: 'approved', type: 'boolean', required: true, description: '是否批准放行' },
        { key: 'comment', type: 'string', required: false, description: '处理备注' },
      ],
      context: {},
      createdAt: new Date().toISOString(),
    },
    onResolve: async () => {},
  },
};
