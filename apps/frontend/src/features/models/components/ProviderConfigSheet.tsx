import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ModelProviderDto, ModelProviderProtocol } from '@studio/contracts';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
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
import { createEmptyProviderForm, toProviderFormValues } from '../adapters';
import { PROVIDER_PROTOCOL_OPTIONS, type ModelProviderFormValues } from '../schema';

interface ProviderConfigSheetProps {
  open: boolean;
  provider: ModelProviderDto | null;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ModelProviderFormValues) => void;
}

/**
 * 供应商配置界面（L3 高级配置 Sheet）：
 * 将 API Key、Base URL、接口协议等敏感/技术参数收纳在侧边抽屉，列表层保持轻量。
 */
export function ProviderConfigSheet({
  open,
  provider,
  submitting,
  onOpenChange,
  onSubmit,
}: ProviderConfigSheetProps) {
  const [form, setForm] = useState<ModelProviderFormValues>(createEmptyProviderForm);
  const editing = Boolean(provider);

  useEffect(() => {
    if (open) {
      setForm(provider ? toProviderFormValues(provider) : createEmptyProviderForm());
    }
  }, [open, provider]);

  return (
    <Sheet open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <SheetContent data-testid="provider-config-sheet" className="max-w-lg">
        <SheetHeader>
          <SheetTitle>{editing ? '供应商配置' : '添加模型供应商'}</SheetTitle>
          <SheetDescription>
            配置服务端点、接口协议与加密凭证；保存后即时生效，无需重启服务。
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div className="space-y-1.5">
            <label htmlFor="provider-name" className="text-xs font-medium">
              供应商名称
            </label>
            <Input
              id="provider-name"
              data-testid="provider-name-input"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="例如 DeepSeek"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="provider-protocol" className="text-xs font-medium">
              接口协议
            </label>
            <Select
              value={form.protocol}
              onValueChange={(v) =>
                setForm((prev) => ({ ...prev, protocol: v as ModelProviderProtocol }))
              }
            >
              <SelectTrigger id="provider-protocol" data-testid="provider-protocol-select">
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

          <div className="space-y-1.5">
            <label htmlFor="provider-base-url" className="text-xs font-medium">
              Base URL
            </label>
            <Input
              id="provider-base-url"
              data-testid="provider-base-url-input"
              value={form.baseUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, baseUrl: e.target.value }))}
              placeholder="https://api.deepseek.com"
            />
            <p className="text-[11px] text-[var(--muted-foreground)]">
              自定义 Base URL 仅允许公网 HTTPS 地址，服务端执行 SSRF 校验并记录审计日志。
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="provider-api-key" className="text-xs font-medium">
              API Key
            </label>
            <Input
              id="provider-api-key"
              data-testid="provider-api-key-input"
              type="password"
              autoComplete="off"
              value={form.apiKey}
              onChange={(e) => setForm((prev) => ({ ...prev, apiKey: e.target.value }))}
              placeholder={provider?.hasApiKey ? '已配置，留空保持不变' : 'sk-...'}
            />
            <p className="text-[11px] text-[var(--muted-foreground)]">
              密钥仅在服务端加密存储与解密使用，不会回传前端或写入日志。
            </p>
          </div>

          <Collapsible className="rounded-lg border border-[var(--border)] px-3 py-2">
            <CollapsibleTrigger className="flex w-full items-center justify-between text-xs font-medium">
              高级：服务端密钥环境变量引用（可选）
              <ChevronDown className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2">
              <Input
                data-testid="provider-env-ref-input"
                value={form.apiKeyEnvRef}
                onChange={(e) => setForm((prev) => ({ ...prev, apiKeyEnvRef: e.target.value }))}
                placeholder="DEEPSEEK_API_KEY"
              />
              <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)]">
                仅保存服务端白名单内的变量名；若已填写上方 API Key，则优先使用加密存储的密钥。
              </p>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--border)] px-6 py-3">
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
            data-testid="provider-config-save-btn"
            disabled={submitting}
            onClick={() => onSubmit(form)}
          >
            {submitting ? '保存中...' : '保存配置'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
