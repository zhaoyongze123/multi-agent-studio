import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { FormDialog } from '@/components/composite/FormDialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import type { SandboxSkillDto } from '../api';
import { toSaveSandboxSkillPayload } from '../adapters';
import { useCreateSandboxSkillMutation, useUpdateSandboxSkillMutation } from '../queries';
import { isSandboxSkillFormSubmittable, type SandboxSkillFormValues } from '../schema';

interface SandboxSkillFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: SandboxSkillDto | null;
  initialValues: SandboxSkillFormValues;
}

export function SandboxSkillFormDialog({
  open,
  onOpenChange,
  editing,
  initialValues,
}: SandboxSkillFormDialogProps) {
  const createMutation = useCreateSandboxSkillMutation();
  const updateMutation = useUpdateSandboxSkillMutation();
  const saving = createMutation.isPending || updateMutation.isPending;

  const [values, setValues] = useState<SandboxSkillFormValues>(initialValues);

  // 每次打开弹窗时使用父组件在打开瞬间生成的初始值
  useEffect(() => {
    if (open) {
      setValues(initialValues);
    }
  }, [open, initialValues]);

  function updateField<K extends keyof SandboxSkillFormValues>(
    key: K,
    value: SandboxSkillFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    if (!isSandboxSkillFormSubmittable(values)) {
      toast.error('请填写 Skill 名称与 Markdown 技能内容');
      return;
    }
    const payload = toSaveSandboxSkillPayload(values);
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, payload });
        toast.success(`已更新 Skill「${payload.name}」`);
      } else {
        await createMutation.mutateAsync(payload);
        toast.success(`已创建 Skill「${payload.name}」`);
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存 Skill 失败');
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={editing ? '编辑 Skill' : '新建 Skill'}
      description="支持标准 Markdown。Agent 绑定该 Skill 后，运行期将把完整技能正文拼装进推理上下文快照。"
      submitLabel={editing ? '保存修改' : '创建 Skill'}
      submitting={saving}
      submitDisabled={!isSandboxSkillFormSubmittable(values)}
      submitTestId="sandbox-save-skill-btn"
      onSubmit={() => void handleSave()}
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2 space-y-1.5">
            <label htmlFor="sb-skill-name" className="font-medium">
              Skill 名称
            </label>
            <Input
              id="sb-skill-name"
              data-testid="sandbox-skill-name-input"
              value={values.name}
              onChange={(e) => updateField('name', e.target.value)}
              placeholder="例如：出库数据核验与报告规范"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sb-skill-version" className="font-medium">
              版本号
            </label>
            <Input
              id="sb-skill-version"
              value={values.version}
              onChange={(e) => updateField('version', e.target.value)}
              placeholder="v1"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sb-skill-desc" className="font-medium">
            用途说明
          </label>
          <Input
            id="sb-skill-desc"
            value={values.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="简述该技能适用的业务边界或规则重点"
          />
        </div>

        <Tabs defaultValue="edit" className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium">技能正文（Markdown）</span>
            <TabsList className="h-7">
              <TabsTrigger value="edit" className="px-2.5 text-xs">
                编辑
              </TabsTrigger>
              <TabsTrigger value="preview" className="px-2.5 text-xs">
                实时预览
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="edit">
            <Textarea
              data-testid="sandbox-skill-content-input"
              rows={10}
              value={values.content}
              onChange={(e) => updateField('content', e.target.value)}
              className="font-mono text-xs"
              placeholder="编写将注入 Agent 推理上下文的 Markdown 规则..."
            />
          </TabsContent>
          <TabsContent value="preview">
            <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
              <MarkdownContent content={values.content || '_暂无内容_'} />
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </FormDialog>
  );
}
