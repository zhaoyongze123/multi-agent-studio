import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 删除 Agent 确认框：提示引用保护语义并执行删除 */
export function DeleteAgentDialog() {
  const { deleteTarget, setDeleteTarget, deleting, handleDelete } = useSandboxAgents();

  return (
    <ConfirmDialog
      open={Boolean(deleteTarget)}
      onOpenChange={(open) => {
        if (!open) setDeleteTarget(null);
      }}
      title="删除 Sandbox Agent"
      description={
        deleteTarget
          ? `确定删除 Agent「${deleteTarget.name}」吗？若仍有 Studio 应用或工作流节点引用该 Agent，服务端将返回 409 阻止删除。`
          : ''
      }
      confirmLabel="确认删除"
      loading={deleting}
      onConfirm={handleDelete}
    />
  );
}
