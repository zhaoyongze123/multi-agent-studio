import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FormDialog } from '@/components/composite/FormDialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { SandboxModelConfigViewDto } from '../api';
import { toSaveSandboxModelPayload } from '../adapters';
import { useCreateSandboxModelMutation, useUpdateSandboxModelMutation } from '../queries';
import {
  SANDBOX_MODEL_PROVIDER_OPTIONS,
  isSandboxModelFormSubmittable,
  type SandboxModelFormValues,
  type SandboxModelProvider,
} from '../schema';

interface SandboxModelFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: SandboxModelConfigViewDto | null;
  allowedEnvRefs: string[];
  initialValues: SandboxModelFormValues;
}

export function SandboxModelFormDialog({
  open,
  onOpenChange,
  editing,
  allowedEnvRefs,
  initialValues,
}: SandboxModelFormDialogProps) {
  const createMutation = useCreateSandboxModelMutation();
  const updateMutation = useUpdateSandboxModelMutation();
  const saving = createMutation.isPending || updateMutation.isPending;

  const [values, setValues] = useState<SandboxModelFormValues>(initialValues);

  // 每次打开弹窗时使用父组件在打开瞬间生成的初始值，避免白名单数据刷新覆盖用户输入
  useEffect(() => {
    if (open) {
      setValues(initialValues);
    }
  }, [open, initialValues]);

  function updateField<K extends keyof SandboxModelFormValues>(
    key: K,
    value: SandboxModelFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    if (!isSandboxModelFormSubmittable(values)) {
      toast.error('请填写模型配置名称、模型标识和 Base URL');
      return;
    }
    const payload = toSaveSandboxModelPayload(values);
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, payload });
        toast.success(`已更新模型配置「${payload.name}」`);
      } else {
        await createMutation.mutateAsync(payload);
        toast.success(`已创建模型配置「${payload.name}」`);
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存模型配置失败');
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? '编辑模型配置' : '新建模型配置'}
      description="安全约束：此处仅选择服务端受允许的环境变量名，运行期在服务端安全读取密钥。"
      submitLabel={editing ? '保存修改' : '创建配置'}
      submitting={saving}
      submitDisabled={!isSandboxModelFormSubmittable(values)}
      submitTestId="sandbox-save-model-btn"
      onSubmit={() => void handleSave()}
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="sb-model-name" className="font-medium">
              配置名称
            </label>
            <Input
              id="sb-model-name"
              data-testid="sandbox-model-name-input"
              value={values.name}
              onChange={(e) => updateField('name', e.target.value)}
              placeholder="例如：DeepSeek Flash 极速模型"
            />
          </div>
          <div className="space-y-1.5">
            <span className="font-medium">Provider 类型</span>
            <Select
              value={values.provider}
              onValueChange={(v) => updateField('provider', v as SandboxModelProvider)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SANDBOX_MODEL_PROVIDER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sb-model-id" className="font-medium">
            模型标识（Model Name）
          </label>
          <Input
            id="sb-model-id"
            data-testid="sandbox-model-id-input"
            value={values.modelName}
            onChange={(e) => updateField('modelName', e.target.value)}
            placeholder="例如：deepseek-chat"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sb-model-url" className="font-medium">
            API Base URL
          </label>
          <Input
            id="sb-model-url"
            value={values.baseUrl}
            onChange={(e) => updateField('baseUrl', e.target.value)}
            placeholder="https://api.deepseek.com"
          />
        </div>

        <div className="space-y-1.5">
          <span className="font-medium">API Key 环境变量引用（白名单受控）</span>
          <Select value={values.apiKeyEnvRef} onValueChange={(v) => updateField('apiKeyEnvRef', v)}>
            <SelectTrigger data-testid="sandbox-model-envref-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {allowedEnvRefs.map((refName) => (
                <SelectItem key={refName} value={refName}>
                  {refName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            不允许在前端输入或保存明文 API Key；请通过服务端环境变量注入对应密钥。
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="sb-model-temp" className="font-medium">
              Temperature (0 - 2)
            </label>
            <Input
              id="sb-model-temp"
              type="number"
              step="0.1"
              min="0"
              max="2"
              value={values.temperature}
              onChange={(e) => updateField('temperature', e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sb-model-tokens" className="font-medium">
              Max Tokens
            </label>
            <Input
              id="sb-model-tokens"
              type="number"
              min="64"
              max="32768"
              value={values.maxTokens}
              onChange={(e) => updateField('maxTokens', e.target.value)}
            />
          </div>
        </div>
      </div>
    </FormDialog>
  );
}
