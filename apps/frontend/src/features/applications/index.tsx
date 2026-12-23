import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { ApplicationsPrimaryButton } from './components/ApplicationActions';
import { useApplicationColumns } from './components/ApplicationColumns';
import { ApplicationEditor } from './components/ApplicationEditor';
import { ApplicationsTable } from './components/ApplicationsTable';
import { useApplicationEditor } from './hooks/useApplicationEditor';

/**
 * 应用管理标准资源页面。
 * 入口仅负责组装：数据与编辑器生命周期由 useApplicationEditor 提供，
 * 列表、配置抽屉与删除确认弹窗由 components 下独立模块承担。
 */
export function ApplicationsPage() {
  const controller = useApplicationEditor();
  const columns = useApplicationColumns({
    agentMap: controller.agentMap,
    workflowNameMap: controller.workflowNameMap,
    agentsLoaded: controller.agentsLoaded,
    onEdit: controller.openEditDrawer,
  });

  return (
    <AdminPageFrame
      title="应用管理"
      actions={<ApplicationsPrimaryButton onClick={controller.openCreateDrawer} />}
    >
      <ApplicationsTable
        columns={columns}
        data={controller.filteredApplications}
        allApplications={controller.applications}
        statusFilter={controller.statusFilter}
        onStatusFilterChange={controller.setStatusFilter}
      />

      <ApplicationEditor controller={controller} />

      <ConfirmDialog
        open={Boolean(controller.deleteTarget)}
        onOpenChange={(open) => {
          if (!open) controller.setDeleteTarget(null);
        }}
        title="删除应用"
        description={
          controller.deleteTarget
            ? `确定删除应用「${controller.deleteTarget.name}」吗？若该应用已发布或存在历史对话记录，服务端将返回 409 阻止删除，请改为「停用」或「归档」。`
            : ''
        }
        confirmLabel="确认删除"
        loading={controller.deleting}
        onConfirm={controller.handleDeleteApp}
      />
    </AdminPageFrame>
  );
}
