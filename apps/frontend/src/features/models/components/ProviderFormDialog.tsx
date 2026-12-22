import { useEffect, useState } from 'react';
import type { ModelProviderDto, ModelProviderProtocol } from '@studio/contracts';
import { FormDialog } from '@/components/composite/FormDialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { createEmptyProviderForm, toProviderFormValues } from '../adapters';
import { PROVIDER_PROTOCOL_OPTIONS, type ModelProviderFormValues } from '../schema';

interface ProviderFormDialogProps {
  open: boolean;
  editingProvider: ModelProviderDto | null;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ModelProviderFormValues) => void;
}

/** 供应商新增/编辑对话框：打开时按编辑对象回填或重置为默认值 */
export function ProviderFormDialog({
  open,
  editingProvider,
  submitting,
  onOpenChange,
  onSubmit,
}: ProviderFormDialogProps) {
  const [form, setForm] = useState<ModelProviderFormValues>(createEmptyProviderForm);

  useEffect(() => {
    if (open) {
      setForm(editingProvider ? toProviderFormValues(editingProvider) : createEmptyProviderForm());
    }
  }, [open, editingProvider]);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editingProvider ? '编辑模型供应商' : '添加模型供应商'}
      submitLabel="保存"
      submitting={submitting}
      onSubmit={() => onSubmit(form)}
    >
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">供应商名称</label>
          <Input
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">协议类型</label>
          <Select
            value={form.protocol}
            onValueChange={(v) =>
              setForm((prev) => ({ ...prev, protocol: v as ModelProviderProtocol }))
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROVIDER_PROTOCOL_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Base URL</label>
          <Input
            value={form.baseUrl}
            onChange={(e) => setForm((prev) => ({ ...prev, baseUrl: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">API Key 环境变量引用</label>
          <Input
            value={form.apiKeyEnvRef}
            onChange={(e) => setForm((prev) => ({ ...prev, apiKeyEnvRef: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">本地密钥（可选，不返回前端）</label>
          <Input
            type="password"
            value={form.apiKey}
            onChange={(e) => setForm((prev) => ({ ...prev, apiKey: e.target.value }))}
            placeholder={editingProvider?.hasApiKey ? '已配置，留空保持不变' : 'sk-...'}
          />
        </div>
      </div>
    </FormDialog>
  );
}
