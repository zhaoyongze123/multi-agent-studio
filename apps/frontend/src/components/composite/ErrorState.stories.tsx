import type { Meta, StoryObj } from '@storybook/react-vite';
import { ErrorState } from './ErrorState.tsx';

const meta: Meta<typeof ErrorState> = {
  title: 'Composite/ErrorState',
  component: ErrorState,
};

export default meta;
type Story = StoryObj<typeof ErrorState>;

export const WithRetry: Story = {
  args: {
    title: '加载工作流失败',
    error: new Error('HTTP 503: Service Unavailable'),
    onRetry: () => {},
  },
};
