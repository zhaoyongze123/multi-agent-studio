import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import type { SandboxModelConfigViewDto } from '../api';
import { useDeleteSandboxModelMutation } from '../queries';

interface SandboxModelsDeleteDialogProps {
  target: SandboxModelConfigViewDto | null;
  onClose: () => void;
}

export function SandboxModelsDeleteDialog({ target, onClose }: SandboxModelsDeleteDialogProps) {
  const deleteMutation = useDeleteSandboxModelMutation();

  async function handleDelete() {
    if (!target) return;
    try {
      await deleteMutation.mutateAsync(target.id);
      toast.success(`已删除模型配置「${target.name}」`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（可能正被 Agent 引用）');
    }
  }

  return (
    <ConfirmDialog
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="删除模型配置"
      description={
        target
          ? `确定删除模型配置「${target.name}」吗？若仍有 Agent 引用此配置，服务端将返回 409 冲突保护。`
          : ''
      }
      confirmLabel="确认删除"
      loading={deleteMutation.isPending}
      onConfirm={handleDelete}
    />
  );
}
