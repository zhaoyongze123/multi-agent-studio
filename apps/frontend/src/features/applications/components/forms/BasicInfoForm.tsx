import { AvatarPicker } from '@/components/composite/AvatarPicker';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { ApplicationEditorModel } from '../../schema';

interface BasicInfoFormProps {
  model: ApplicationEditorModel;
  onChange: (patch: Partial<ApplicationEditorModel>) => void;
}

/** 基础信息 Tab：头像、名称、分类、简介、描述与标签 */
export function BasicInfoForm({ model, onChange }: BasicInfoFormProps) {
  return (
    <>
      <AvatarPicker
        value={model.avatar}
        name={model.name || '应用'}
        fallbackIcon="layers"
        fallbackTone="indigo"
        onChange={(avatar) => onChange({ avatar })}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="app-name" className="font-medium text-[var(--foreground)]">
            应用名称
          </label>
          <Input
            id="app-name"
            data-testid="app-name-input"
            value={model.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="例如：合同审核与风险提示助手"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="app-category" className="font-medium text-[var(--foreground)]">
            业务分类
          </label>
          <Input
            id="app-category"
            value={model.category}
            onChange={(e) => onChange({ category: e.target.value })}
            placeholder="例如：供应链财务 / 经营风控 / 研发协作"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="app-summary" className="font-medium text-[var(--foreground)]">
          一句话简介（展示于应用广场与对话标题栏）
        </label>
        <Input
          id="app-summary"
          value={model.summary}
          onChange={(e) => onChange({ summary: e.target.value })}
          placeholder="简明概括该应用面向业务用户提供的核心价值..."
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="app-desc" className="font-medium text-[var(--foreground)]">
          详细描述
        </label>
        <Textarea
          id="app-desc"
          value={model.description}
          onChange={(e) => onChange({ description: e.target.value })}
          rows={3}
          placeholder="说明适用场景、输入要求、自动化协作流程及交付物..."
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="app-tags" className="font-medium text-[var(--foreground)]">
          标签（使用逗号分隔）
        </label>
        <Input
          id="app-tags"
          value={model.tagsText}
          onChange={(e) => onChange({ tagsText: e.target.value })}
          placeholder="例如：合同审核, 自动审批, 返工复核"
        />
      </div>
    </>
  );
}
