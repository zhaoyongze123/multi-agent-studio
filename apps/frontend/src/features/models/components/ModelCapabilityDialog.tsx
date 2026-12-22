import { useEffect, useState } from 'react';
import type { ModelDefinitionDto } from '@studio/contracts';
import { FormDialog } from '@/components/composite/FormDialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { toModelCapabilityFormValues } from '../adapters';
import { DEFAULT_CONTEXT_WINDOW, type ModelCapabilityFormValues } from '../schema';

interface ModelCapabilityDialogProps {
  model: ModelDefinitionDto | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (model: ModelDefinitionDto, values: ModelCapabilityFormValues) => void;
}

/** 模型能力配置对话框：展示名称、上下文窗口与四项能力开关 */
export function ModelCapabilityDialog({
  model,
  submitting,
  onClose,
  onSubmit,
}: ModelCapabilityDialogProps) {
  const [form, setForm] = useState<ModelCapabilityFormValues>({
    name: '',
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    vision: false,
    tools: true,
    reasoning: false,
    structuredOutput: true,
  });

  useEffect(() => {
    if (model) {
      setForm(toModelCapabilityFormValues(model));
    }
  }, [model]);

  return (
    <FormDialog
      open={Boolean(model)}
      onOpenChange={(open) => !open && onClose()}
      title={`配置模型能力 · ${model?.id ?? ''}`}
      submitLabel="保存"
      submitting={submitting}
      onSubmit={() => {
        if (model) onSubmit(model, form);
      }}
    >
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">显示名称</label>
          <Input
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">上下文窗口</label>
          <Input
            value={form.contextWindow}
            onChange={(e) => setForm((prev) => ({ ...prev, contextWindow: e.target.value }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox
              checked={form.vision}
              onCheckedChange={(v) => setForm((prev) => ({ ...prev, vision: Boolean(v) }))}
            />
            <span>支持多模态视觉</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox
              checked={form.tools}
              onCheckedChange={(v) => setForm((prev) => ({ ...prev, tools: Boolean(v) }))}
            />
            <span>支持工具调用</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox
              checked={form.reasoning}
              onCheckedChange={(v) => setForm((prev) => ({ ...prev, reasoning: Boolean(v) }))}
            />
            <span>支持深度思考</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox
              checked={form.structuredOutput}
              onCheckedChange={(v) =>
                setForm((prev) => ({ ...prev, structuredOutput: Boolean(v) }))
              }
            />
            <span>支持结构化输出</span>
          </label>
        </div>
      </div>
    </FormDialog>
  );
}
