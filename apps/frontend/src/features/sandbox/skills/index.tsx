import { useCallback, useState } from 'react';
import { Plus } from 'lucide-react';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { SandboxSkillDto } from '../api';
import { toSandboxSkillFormValues } from './adapters';
import { SandboxSkillFormDialog } from './components/SandboxSkillFormDialog';
import { SandboxSkillPreviewDrawer } from './components/SandboxSkillPreviewDrawer';
import { SandboxSkillsDeleteDialog } from './components/SandboxSkillsDeleteDialog';
import { SandboxSkillsList } from './components/SandboxSkillsList';
import { useSandboxSkillsQuery } from './queries';
import { SANDBOX_SKILL_FORM_DEFAULTS, type SandboxSkillFormValues } from './schema';

/**
 * Sandbox Skill 技能库页面：入口仅负责查询与弹窗/抽屉状态编排，
 * 列表、卡片、预览、表单与删除确认由 components 各自承担。
 */
export function SandboxSkillsPage() {
  const skillsQuery = useSandboxSkillsQuery();

  const [previewSkill, setPreviewSkill] = useState<SandboxSkillDto | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SandboxSkillDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SandboxSkillDto | null>(null);
  const [formInitialValues, setFormInitialValues] = useState<SandboxSkillFormValues>(
    SANDBOX_SKILL_FORM_DEFAULTS,
  );

  const handleCreate = useCallback(() => {
    setEditing(null);
    setFormInitialValues(toSandboxSkillFormValues(null));
    setDialogOpen(true);
  }, []);

  const handleEdit = useCallback((skill: SandboxSkillDto) => {
    setEditing(skill);
    setFormInitialValues(toSandboxSkillFormValues(skill));
    setDialogOpen(true);
  }, []);

  const handleDelete = useCallback((skill: SandboxSkillDto) => {
    setDeleteTarget(skill);
  }, []);

  return (
    <AdminPageFrame
      title="Skills 技能库"
      badge={<Badge variant="info">Agent Sandbox</Badge>}
      actions={
        <Button
          type="button"
          size="sm"
          data-testid="sandbox-create-skill-btn"
          onClick={handleCreate}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          新建 Skill
        </Button>
      }
    >
      <SandboxSkillsList
        skills={skillsQuery.data?.skills ?? []}
        isLoading={skillsQuery.isLoading}
        error={skillsQuery.isError ? skillsQuery.error : null}
        onRetry={() => void skillsQuery.refetch()}
        onPreview={setPreviewSkill}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />

      <SandboxSkillPreviewDrawer skill={previewSkill} onClose={() => setPreviewSkill(null)} />

      <SandboxSkillFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        initialValues={formInitialValues}
      />

      <SandboxSkillsDeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
    </AdminPageFrame>
  );
}
