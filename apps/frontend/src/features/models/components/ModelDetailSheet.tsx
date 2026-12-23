import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ModelBrand, ModelDefinitionDto } from '@studio/contracts';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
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

function CapabilityRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <Checkbox
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onChange(value === true)}
      />
      {label}
    </label>
  );
}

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

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3 text-xs">
            <div>
              <dt className="text-[var(--muted-foreground)]">定义 ID</dt>
              <dd className="font-mono break-all">{model.id}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">供应商</dt>
              <dd className="truncate">{model.providerName}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">来源</dt>
              <dd>{model.discovered ? '模型发现同步' : '手动添加'}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">凭证状态</dt>
              <dd>
                {model.configured ? (
                  <StatusBadge status="configured" label="凭证已配置" />
                ) : (
                  <StatusBadge status="pending" label="凭证未配置" />
                )}
              </dd>
            </div>
          </dl>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">模型名称</label>
              <Input
                data-testid="model-detail-name"
                value={form.name}
                disabled={systemAsset}
                onChange={(e) => update('name', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">模型标识（modelId）</label>
              <Input
                data-testid="model-detail-model-id"
                value={form.modelId}
                disabled={systemAsset}
                onChange={(e) => update('modelId', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">品牌</label>
              <Select
                value={form.brand}
                disabled={systemAsset}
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
                disabled={systemAsset}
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
                disabled={systemAsset}
                onChange={(e) => update('temperature', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Max Tokens</label>
              <Input
                type="number"
                value={form.maxTokens}
                disabled={systemAsset}
                onChange={(e) => update('maxTokens', e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium">模型能力</div>
            <div className="grid grid-cols-2 gap-2">
              <CapabilityRow
                label="工具调用（Tools）"
                checked={form.tools}
                disabled={systemAsset}
                onChange={(v) => update('tools', v)}
              />
              <CapabilityRow
                label="视觉输入（Vision）"
                checked={form.vision}
                disabled={systemAsset}
                onChange={(v) => update('vision', v)}
              />
              <CapabilityRow
                label="推理模型（Reasoning）"
                checked={form.reasoning}
                disabled={systemAsset}
                onChange={(v) => update('reasoning', v)}
              />
              <CapabilityRow
                label="结构化输出（JSON）"
                checked={form.structuredOutput}
                disabled={systemAsset}
                onChange={(v) => update('structuredOutput', v)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 rounded-lg border border-[var(--border)] px-3 py-2.5">
            <label className="flex items-center gap-2 text-xs font-medium">
              <Switch
                checked={form.enabled}
                disabled={systemAsset}
                onCheckedChange={(v) => update('enabled', v)}
              />
              启用模型
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              <Switch
                data-testid="model-detail-default-switch"
                checked={form.isDefault}
                disabled={systemAsset}
                onCheckedChange={(v) => update('isDefault', v)}
              />
              设为默认模型
            </label>
          </div>

          {systemAsset && (
            <p className="text-[11px] text-[var(--muted-foreground)]">
              系统内置模型资产由平台安装脚本维护，管理端只读，不可编辑或删除。
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] px-6 py-3">
          {systemAsset ? (
            <span />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="model-detail-delete-btn"
              className="text-[var(--destructive)]"
              disabled={submitting}
              onClick={() => onDelete(model)}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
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
                {submitting ? '保存中...' : '保存'}
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
