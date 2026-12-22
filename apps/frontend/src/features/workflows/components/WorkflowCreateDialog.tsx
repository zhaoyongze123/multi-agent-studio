import { useState } from 'react';
import { toast } from 'sonner';
import { FormDialog } from '@/components/composite/FormDialog';
import { Input } from '@/components/ui/input';
import {
  createWorkflowFromTemplate,
  WORKFLOW_STARTER_TEMPLATES,
  type WorkflowTemplateId,
} from '@/lib/dsl-utils';
import { workflowsApi } from '../api';
import { useInvalidateWorkflows } from '../queries';

interface WorkflowCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (workflowId: string) => void;
}

/** 新建流程弹窗：选择起步模板并填写名称描述，创建成功后交由页面跳转设计器 */
export function WorkflowCreateDialog({ open, onOpenChange, onCreated }: WorkflowCreateDialogProps) {
  const invalidateWorkflows = useInvalidateWorkflows();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<WorkflowTemplateId>('single_agent');

  const handleCreateWorkflow = async () => {
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      const workflowId = `wf_${Date.now().toString(36)}`;
      const dsl = createWorkflowFromTemplate(
        selectedTemplate,
        workflowId,
        newName.trim(),
        newDesc.trim(),
      );
      await workflowsApi.create(dsl);
      await invalidateWorkflows();
      toast.success('流程已创建');
      onOpenChange(false);
      setNewName('');
      setNewDesc('');
      setSelectedTemplate('single_agent');
      onCreated(workflowId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建流程失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="新建协作流程"
      description="选择一个起步模板，创建后进入可视化流程设计器。"
      size="md"
      submitLabel="创建并进入设计器"
      submitting={creating}
      submitDisabled={!newName.trim()}
      submitTestId="confirm-create-workflow-btn"
      onSubmit={() => void handleCreateWorkflow()}
    >
      <div className="space-y-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium">选择起步模板</label>
          <div className="grid grid-cols-2 gap-2">
            {WORKFLOW_STARTER_TEMPLATES.map((tpl) => {
              const active = selectedTemplate === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  data-testid={`wf-template-${tpl.id}`}
                  onClick={() => setSelectedTemplate(tpl.id)}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary)]/5 ring-1 ring-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]/40'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--foreground)]">{tpl.title}</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[var(--muted-foreground)]">
                    {tpl.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">流程名称</label>
          <Input
            data-testid="new-workflow-name-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="例如：通用文档摘要与审校流程"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">流程描述</label>
          <Input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="描述该流程解决的业务问题"
          />
        </div>
      </div>
    </FormDialog>
  );
}
