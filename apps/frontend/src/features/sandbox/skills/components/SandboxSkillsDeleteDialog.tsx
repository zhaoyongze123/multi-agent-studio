import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import type { SandboxSkillDto } from '../api';
import { useDeleteSandboxSkillMutation } from '../queries';

interface SandboxSkillsDeleteDialogProps {
  target: SandboxSkillDto | null;
  onClose: () => void;
}

export function SandboxSkillsDeleteDialog({ target, onClose }: SandboxSkillsDeleteDialogProps) {
  const deleteMutation = useDeleteSandboxSkillMutation();

  async function handleDelete() {
    if (!target) return;
    try {
      await deleteMutation.mutateAsync(target.id);
      toast.success(`已删除 Skill「${target.name}」`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（可能正被 Agent 绑定）');
    }
  }

  return (
    <ConfirmDialog
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="删除 Skill"
      description={
        target
          ? `确定删除技能「${target.name}」吗？若仍有 Agent 绑定此 Skill，服务端将阻止删除。`
          : ''
      }
      confirmLabel="确认删除"
      loading={deleteMutation.isPending}
      onConfirm={handleDelete}
    />
  );
}
