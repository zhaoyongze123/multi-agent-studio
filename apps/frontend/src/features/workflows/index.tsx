import { useCallback, useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Button } from '@/components/ui/button';
import type { WorkflowRecord } from '@/lib/api';
import { workflowsApi } from './api';
import { WorkflowCreateDialog } from './components/WorkflowCreateDialog';
import { WorkflowVersionsDrawer } from './components/WorkflowVersionsDrawer';
import { WorkflowsTable } from './components/WorkflowsTable';
import { useWorkflowsColumns } from './components/WorkflowsColumns';
import { useInvalidateWorkflows, useWorkflowsSummaryQuery } from './queries';

/**
 * 流程中心页面入口：仅负责数据查询与业务操作编排，
 * 表格、列定义、新建弹窗与版本抽屉由 components 拆分承担。
 */
export function WorkflowsPage() {
  const navigate = useNavigate();
  const invalidateWorkflows = useInvalidateWorkflows();
  const [createOpen, setCreateOpen] = useState(false);
  const [versionsWfId, setVersionsWfId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkflowRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const workflowsQuery = useWorkflowsSummaryQuery();
  const data = workflowsQuery.data?.workflows ?? [];

  const handleShowVersions = useCallback((wf: WorkflowRecord) => {
    setVersionsWfId(wf.id);
  }, []);

  const handleArchive = useCallback(
    async (wf: WorkflowRecord) => {
      try {
        await workflowsApi.archive(wf.id);
        toast.success(`已归档流程「${wf.name}」`);
        await invalidateWorkflows();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '归档失败');
      }
    },
    [invalidateWorkflows],
  );

  const handleRestore = useCallback(
    async (wf: WorkflowRecord) => {
      try {
        await workflowsApi.restore(wf.id);
        toast.success(`已恢复流程「${wf.name}」`);
        await invalidateWorkflows();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '恢复失败');
      }
    },
    [invalidateWorkflows],
  );

  const handleDelete = useCallback((wf: WorkflowRecord) => {
    setDeleteTarget(wf);
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await workflowsApi.remove(deleteTarget.id);
      toast.success(`已删除流程「${deleteTarget.name}」`);
      setDeleteTarget(null);
      await invalidateWorkflows();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
    }
  };

  const columns = useWorkflowsColumns({
    onShowVersions: handleShowVersions,
    onArchive: (wf) => void handleArchive(wf),
    onRestore: (wf) => void handleRestore(wf),
    onDelete: handleDelete,
  });

  return (
    <AdminPageFrame
      title="流程中心"
      actions={
        <Button data-testid="create-workflow-btn" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> 新建流程
        </Button>
      }
    >
      <WorkflowsTable
        data={data}
        columns={columns}
        isLoading={workflowsQuery.isLoading}
        error={workflowsQuery.error}
        onRetry={() => void workflowsQuery.refetch()}
      />

      <WorkflowCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(workflowId) =>
          void navigate({ to: '/studio/$workflowId', params: { workflowId }, search: true })
        }
      />

      <WorkflowVersionsDrawer workflowId={versionsWfId} onClose={() => setVersionsWfId(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="确认删除流程"
        description={`确定删除流程「${deleteTarget?.name ?? ''}」吗？若该流程已被应用或历史运行引用，系统将拒绝删除并提示改用归档。`}
        confirmLabel="确认删除"
        variant="destructive"
        loading={deleting}
        confirmTestId="confirm-delete-workflow"
        onConfirm={() => handleConfirmDelete()}
      />
    </AdminPageFrame>
  );
}
