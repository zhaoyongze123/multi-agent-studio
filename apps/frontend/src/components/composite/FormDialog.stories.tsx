import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { FormDialog } from './FormDialog.tsx';

const meta: Meta<typeof FormDialog> = {
  title: 'Composite/FormDialog',
  component: FormDialog,
};

export default meta;
type Story = StoryObj<typeof FormDialog>;

export const Interactive: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button onClick={() => setOpen(true)}>打开表单弹窗</Button>
        <FormDialog
          open={open}
          onOpenChange={setOpen}
          title="新建多智能体协作流程"
          description="创建后进入设计器。"
          onSubmit={() => setOpen(false)}
        >
          <Input placeholder="输入流程名称" />
        </FormDialog>
      </>
    );
  },
};
