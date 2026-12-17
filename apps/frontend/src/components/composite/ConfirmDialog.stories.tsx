import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../ui/button.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';

const meta: Meta<typeof ConfirmDialog> = {
  title: 'Composite/ConfirmDialog',
  component: ConfirmDialog,
};

export default meta;
type Story = StoryObj<typeof ConfirmDialog>;

export const DangerConfirm: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          删除节点
        </Button>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="确认删除节点"
          description="该节点存在关联连线，删除后将同时移除相关连线。"
          confirmLabel="确认删除"
          onConfirm={() => setOpen(false)}
        />
      </>
    );
  },
};
