import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ModelBrand, ModelDefinitionDto } from '@studio/contracts';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { getAssetKindLabel, isSystemAsset } from '@/features/sandbox/asset-kind';
import { toModelFormValues } from '../adapters';
import { MODEL_BRAND_OPTIONS, type ModelFormValues } from '../schema';

interface ModelDetailSheetProps {
  model: ModelDefinitionDto | null;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (model: ModelDefinitionDto, values: ModelFormValues) => void;
  onDelete: (model: ModelDefinitionDto) => void;
}

const CAPABILITY_OPTIONS = [
  ['tools', '工具调用（Tools）'],
  ['vision', '视觉输入（Vision）'],
  ['reasoning', '推理模型（Reasoning）'],
  ['structuredOutput', '结构化输出（JSON）'],
] as const;

/**
 * 模型详情与编辑 Sheet：展示完整参数（模型标识、供应商、上下文、能力、默认参数、来源与资产归属），
 * 系统内置资产只读展示并禁用编辑/删除。
 */
export function ModelDetailSheet({
  model,
  submitting,
  onOpenChange,
  onSave,
  onDelete,
}: ModelDetailSheetProps) {
  const [form, setForm] = useState<ModelFormValues | null>(null);
  const systemAsset = model ? isSystemAsset(model) : false;

  useEffect(() => {
    setForm(model ? toModelFormValues(model) : null);
  }, [model]);

  if (!model || !form) return null;

  const update = <K extends keyof ModelFormValues>(key: K, value: ModelFormValues[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));

  return (
    <Sheet open={Boolean(model)} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <SheetContent data-testid="model-detail-sheet" className="max-w-xl">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <span>{model.name}</span>
            {systemAsset && <Badge variant="info">{getAssetKindLabel(model.assetKind)}</Badge>}
            {model.isDefault && <Badge variant="primary">默认模型</Badge>}
          </SheetTitle>
          <SheetDescription>模型完整参数与运行配置；保存后立即作用于运行时。</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3 text-xs">
            <div>
              <dt className="text-muted-foreground">定义 ID</dt>
              <dd className="font-mono break-all">{model.id}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">供应商</dt>
              <dd className="truncate">{model.providerName}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">来源</dt>
              <dd>{model.discovered ? '模型发现同步' : '手动添加'}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">凭证状态</dt>
              <dd>
                {model.configured ? (
                  <StatusBadge status="configured" label="凭证已配置" />
                ) : (
                  <StatusBadge status="pending" label="凭证未配置" />
                )}
              </dd>
            </div>
          </dl>

          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-disabled={systemAsset || undefined}>
              <FieldLabel htmlFor="model-detail-name">模型名称</FieldLabel>
              <Input
                id="model-detail-name"
                data-testid="model-detail-name"
                value={form.name}
                disabled={systemAsset}
                onChange={(e) => update('name', e.target.value)}
              />
            </Field>
            <Field data-disabled={systemAsset || undefined}>
              <FieldLabel htmlFor="model-detail-model-id">模型标识（modelId）</FieldLabel>
              <Input
                id="model-detail-model-id"
                data-testid="model-detail-model-id"
                value={form.modelId}
                disabled={systemAsset}
                onChange={(e) => update('modelId', e.target.value)}
              />
            </Field>
            <Field data-disabled={systemAsset || undefined}>
              <FieldLabel htmlFor="model-detail-brand">品牌</FieldLabel>
              <Select
                value={form.brand}
                disabled={systemAsset}
                onValueChange={(v) => update('brand', v as ModelBrand)}
              >
                <SelectTrigger id="model-detail-brand">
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
            <Field data-disabled={systemAsset || undefined}>
              <FieldLabel htmlFor="model-detail-context-window">上下文窗口</FieldLabel>
              <Input
                id="model-detail-context-window"
                type="number"
                value={form.contextWindow}
                disabled={systemAsset}
                onChange={(e) => update('contextWindow', e.target.value)}
              />
            </Field>
            <Field data-disabled={systemAsset || undefined}>
              <FieldLabel htmlFor="model-detail-temperature">Temperature</FieldLabel>
              <Input
                id="model-detail-temperature"
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={form.temperature}
                disabled={systemAsset}
                onChange={(e) => update('temperature', e.target.value)}
              />
            </Field>
            <Field data-disabled={systemAsset || undefined}>
              <FieldLabel htmlFor="model-detail-max-tokens">Max Tokens</FieldLabel>
              <Input
                id="model-detail-max-tokens"
                type="number"
                value={form.maxTokens}
                disabled={systemAsset}
                onChange={(e) => update('maxTokens', e.target.value)}
              />
            </Field>
          </FieldGroup>

          <FieldSet>
            <FieldLegend variant="label">模型能力</FieldLegend>
            <FieldGroup className="grid gap-3 sm:grid-cols-2">
              {CAPABILITY_OPTIONS.map(([key, label]) => (
                <Field
                  key={key}
                  orientation="horizontal"
                  data-disabled={systemAsset || undefined}
                >
                  <Checkbox
                    id={`model-detail-${key}`}
                    checked={form[key]}
                    disabled={systemAsset}
                    onCheckedChange={(value) => update(key, value === true)}
                  />
                  <FieldLabel htmlFor={`model-detail-${key}`} className="font-normal">
                    {label}
                  </FieldLabel>
                </Field>
              ))}
            </FieldGroup>
          </FieldSet>

          <FieldSet>
            <FieldLegend variant="label">运行选项</FieldLegend>
            <FieldGroup className="gap-3 rounded-lg border px-3 py-2.5">
              <Field orientation="horizontal" data-disabled={systemAsset || undefined}>
                <Switch
                  id="model-detail-enabled"
                  checked={form.enabled}
                  disabled={systemAsset}
                  onCheckedChange={(v) => update('enabled', v)}
                />
                <FieldLabel htmlFor="model-detail-enabled" className="font-normal">
                  启用模型
                </FieldLabel>
              </Field>
              <Field orientation="horizontal" data-disabled={systemAsset || undefined}>
                <Switch
                  id="model-detail-default"
                  data-testid="model-detail-default-switch"
                  checked={form.isDefault}
                  disabled={systemAsset}
                  onCheckedChange={(v) => update('isDefault', v)}
                />
                <FieldLabel htmlFor="model-detail-default" className="font-normal">
                  设为默认模型
                </FieldLabel>
              </Field>
            </FieldGroup>
          </FieldSet>

          {systemAsset && (
            <FieldDescription>
              系统内置模型资产由平台安装脚本维护，管理端只读，不可编辑或删除。
            </FieldDescription>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t px-6 py-3">
          {systemAsset ? (
            <span />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="model-detail-delete-btn"
              className="text-destructive"
              disabled={submitting}
              onClick={() => onDelete(model)}
            >
              <Trash2 data-icon="inline-start" />
              删除模型
            </Button>
          )}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              关闭
            </Button>
            {!systemAsset && (
              <Button
                type="button"
                size="sm"
                data-testid="model-detail-save-btn"
                disabled={submitting}
                onClick={() => onSave(model, form)}
              >
                {submitting && <Spinner data-icon="inline-start" />}
                {submitting ? '保存中...' : '保存'}
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
