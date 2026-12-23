import { useEffect, useState } from 'react';
import type { ModelBrand, ModelProviderDto } from '@studio/contracts';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { createEmptyModelForm } from '../adapters';
import { MODEL_BRAND_OPTIONS, type ModelFormValues } from '../schema';

interface AddModelDialogProps {
  open: boolean;
  providers: ModelProviderDto[];
  defaultProviderId?: string;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ModelFormValues) => void;
}

/** 手动添加模型对话框：保留手动配置能力，与供应商模型发现同步互补 */
export function AddModelDialog({
  open,
  providers,
  defaultProviderId,
  submitting,
  onOpenChange,
  onSubmit,
}: AddModelDialogProps) {
  const [form, setForm] = useState<ModelFormValues>(() => createEmptyModelForm(defaultProviderId));

  useEffect(() => {
    if (open) {
      const providerId =
        defaultProviderId && providers.some((p) => p.id === defaultProviderId)
          ? defaultProviderId
          : (providers[0]?.id ?? '');
      setForm(createEmptyModelForm(providerId));
    }
  }, [open, defaultProviderId, providers]);

  const update = <K extends keyof ModelFormValues>(key: K, value: ModelFormValues[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent data-testid="add-model-dialog" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>手动添加模型</DialogTitle>
          <DialogDescription>
            为已配置的供应商添加模型定义；也可在供应商菜单中使用「拉取模型」自动发现。
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">所属供应商</label>
              <Select
                value={form.providerId}
                onValueChange={(v) => update('providerId', v)}
              >
                <SelectTrigger data-testid="model-form-provider-select">
                  <SelectValue placeholder="选择供应商" />
                </SelectTrigger>
                <SelectContent>
                  {providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">模型标识（modelId）</label>
              <Input
                data-testid="model-form-model-id"
                value={form.modelId}
                onChange={(e) => update('modelId', e.target.value)}
                placeholder="deepseek-chat"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">显示名称</label>
              <Input
                data-testid="model-form-name"
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                placeholder="DeepSeek Chat"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">品牌</label>
              <Select
                value={form.brand}
                onValueChange={(v) => update('brand', v as ModelBrand)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODEL_BRAND_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">上下文窗口</label>
              <Input
                type="number"
                value={form.contextWindow}
                onChange={(e) => update('contextWindow', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Temperature</label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={form.temperature}
                onChange={(e) => update('temperature', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Max Tokens</label>
              <Input
                type="number"
                value={form.maxTokens}
                onChange={(e) => update('maxTokens', e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium">模型能力</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['tools', '工具调用'],
                  ['vision', '视觉输入'],
                  ['reasoning', '推理模型'],
                  ['structuredOutput', '结构化输出'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={form[key]}
                    onCheckedChange={(value) => update(key, value === true)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 text-xs font-medium">
              <Switch checked={form.enabled} onCheckedChange={(v) => update('enabled', v)} />
              启用模型
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              <Switch checked={form.isDefault} onCheckedChange={(v) => update('isDefault', v)} />
              设为默认模型
            </label>
          </div>
        </div>

        <DialogFooter className="mt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="model-form-submit-btn"
            disabled={submitting}
            onClick={() => onSubmit(form)}
          >
            {submitting ? '保存中...' : '添加模型'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
