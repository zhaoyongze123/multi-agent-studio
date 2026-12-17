import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../ui/button.tsx';
import { FormDrawer } from './FormDrawer.tsx';

const meta: Meta<typeof FormDrawer> = {
  title: 'Composite/FormDrawer',
  component: FormDrawer,
};

export default meta;
type Story = StoryObj<typeof FormDrawer>;

export const Interactive: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button onClick={() => setOpen(true)}>打开抽屉</Button>
        <FormDrawer
          open={open}
          onOpenChange={setOpen}
          title="Agent 详情"
          subtitle="Agent ID: data-calculation-agent"
        >
          <div className="text-xs text-[var(--muted-foreground)]">抽屉正文内容区域</div>
        </FormDrawer>
      </>
    );
  },
};
