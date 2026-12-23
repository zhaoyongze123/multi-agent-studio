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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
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

const CAPABILITY_OPTIONS = [
  ['tools', '工具调用'],
  ['vision', '视觉输入'],
  ['reasoning', '推理模型'],
  ['structuredOutput', '结构化输出'],
] as const;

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

        <div className="max-h-[60vh] overflow-y-auto py-2 pr-1">
          <FieldGroup>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="model-form-provider">所属供应商</FieldLabel>
                <Select value={form.providerId} onValueChange={(v) => update('providerId', v)}>
                  <SelectTrigger id="model-form-provider" data-testid="model-form-provider-select">
                    <SelectValue placeholder="选择供应商" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {providers.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="model-form-model-id">模型标识（modelId）</FieldLabel>
                <Input
                  id="model-form-model-id"
                  data-testid="model-form-model-id"
                  value={form.modelId}
                  onChange={(e) => update('modelId', e.target.value)}
                  placeholder="deepseek-chat"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="model-form-name">显示名称</FieldLabel>
                <Input
                  id="model-form-name"
                  data-testid="model-form-name"
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  placeholder="DeepSeek Chat"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="model-form-brand">品牌</FieldLabel>
                <Select
                  value={form.brand}
                  onValueChange={(v) => update('brand', v as ModelBrand)}
                >
                  <SelectTrigger id="model-form-brand">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {MODEL_BRAND_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="model-form-context-window">上下文窗口</FieldLabel>
                <Input
                  id="model-form-context-window"
                  type="number"
                  value={form.contextWindow}
                  onChange={(e) => update('contextWindow', e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="model-form-temperature">Temperature</FieldLabel>
                <Input
                  id="model-form-temperature"
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={form.temperature}
                  onChange={(e) => update('temperature', e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="model-form-max-tokens">Max Tokens</FieldLabel>
                <Input
                  id="model-form-max-tokens"
                  type="number"
                  value={form.maxTokens}
                  onChange={(e) => update('maxTokens', e.target.value)}
                />
              </Field>
            </FieldGroup>

            <FieldSet>
              <FieldLegend variant="label">模型能力</FieldLegend>
              <FieldDescription>按模型实际支持的能力勾选。</FieldDescription>
              <FieldGroup className="grid gap-3 sm:grid-cols-2">
                {CAPABILITY_OPTIONS.map(([key, label]) => (
                  <Field key={key} orientation="horizontal">
                    <Checkbox
                      id={`model-form-${key}`}
                      checked={form[key]}
                      onCheckedChange={(value) => update(key, value === true)}
                    />
                    <FieldLabel htmlFor={`model-form-${key}`} className="font-normal">
                      {label}
                    </FieldLabel>
                  </Field>
                ))}
              </FieldGroup>
            </FieldSet>

            <FieldSet>
              <FieldLegend variant="label">运行选项</FieldLegend>
              <FieldGroup className="gap-3">
                <Field orientation="horizontal">
                  <Switch
                    id="model-form-enabled"
                    checked={form.enabled}
                    onCheckedChange={(v) => update('enabled', v)}
                  />
                  <FieldLabel htmlFor="model-form-enabled" className="font-normal">
                    启用模型
                  </FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <Switch
                    id="model-form-default"
                    checked={form.isDefault}
                    onCheckedChange={(v) => update('isDefault', v)}
                  />
                  <FieldLabel htmlFor="model-form-default" className="font-normal">
                    设为默认模型
                  </FieldLabel>
                </Field>
              </FieldGroup>
            </FieldSet>
          </FieldGroup>
        </div>

        <DialogFooter>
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
            {submitting && <Spinner data-icon="inline-start" />}
            {submitting ? '保存中...' : '添加模型'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
