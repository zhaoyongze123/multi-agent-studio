import { useCallback, useState } from 'react';
import { Plus } from 'lucide-react';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { SandboxModelConfigViewDto } from '../api';
import { toSandboxModelFormValues } from './adapters';
import { SandboxModelFormDialog } from './components/SandboxModelFormDialog';
import { SandboxModelsDeleteDialog } from './components/SandboxModelsDeleteDialog';
import { SandboxModelsTable } from './components/SandboxModelsTable';
import { useSandboxModelsQuery } from './queries';
import { SANDBOX_MODEL_FORM_DEFAULTS, type SandboxModelFormValues } from './schema';

/**
 * Sandbox 模型配置管理页面：入口仅负责查询与弹窗状态编排，
 * 表格、列定义、表单与删除确认由 components 各自承担。
 */
export function SandboxModelsPage() {
  const modelsQuery = useSandboxModelsQuery();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SandboxModelConfigViewDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SandboxModelConfigViewDto | null>(null);
  const [formInitialValues, setFormInitialValues] = useState<SandboxModelFormValues>(
    SANDBOX_MODEL_FORM_DEFAULTS,
  );

  // 环境变量白名单以服务端返回为准，前端不维护硬编码回退。
  const allowedEnvRefs = modelsQuery.data?.allowedApiKeyEnvRefs ?? [];

  const handleCreate = useCallback(() => {
    setEditing(null);
    setFormInitialValues(toSandboxModelFormValues(null, allowedEnvRefs[0] ?? ''));
    setDialogOpen(true);
  }, [allowedEnvRefs]);

  const handleEdit = useCallback((item: SandboxModelConfigViewDto) => {
    setEditing(item);
    setFormInitialValues(toSandboxModelFormValues(item));
    setDialogOpen(true);
  }, []);

  const handleDelete = useCallback((item: SandboxModelConfigViewDto) => {
    setDeleteTarget(item);
  }, []);

  return (
    <AdminPageFrame
      title="模型配置"
      badge={<Badge variant="info">Agent Sandbox</Badge>}
      actions={
        <Button
          type="button"
          size="sm"
          data-testid="sandbox-create-model-btn"
          onClick={handleCreate}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          新建模型配置
        </Button>
      }
    >
      <SandboxModelsTable
        data={modelsQuery.data?.models ?? []}
        isLoading={modelsQuery.isLoading}
        error={modelsQuery.isError ? modelsQuery.error : null}
        onRetry={() => void modelsQuery.refetch()}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />

      <SandboxModelFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        allowedEnvRefs={allowedEnvRefs}
        initialValues={formInitialValues}
      />

      <SandboxModelsDeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
    </AdminPageFrame>
  );
}
