import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ModelProviderDto, ModelProviderProtocol } from '@studio/contracts';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { createEmptyProviderForm, toProviderFormValues } from '../adapters';
import {
  PROVIDER_LOGO_PRESETS,
  PROVIDER_PROTOCOL_OPTIONS,
  type ModelProviderFormValues,
} from '../schema';
import { ProviderBrandMark } from './ProviderBrandMark';

interface ProviderConfigSheetProps {
  open: boolean;
  provider: ModelProviderDto | null;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ModelProviderFormValues) => void;
}

/**
 * 供应商配置界面（L3 高级配置 Sheet）：
 * 将 Logo、API Key、Base URL、接口协议等配置收纳在侧边抽屉，列表层保持轻量。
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

  const selectedLogo = PROVIDER_LOGO_PRESETS.some((preset) => preset.value === form.logo)
    ? form.logo || 'none'
    : '';

  return (
    <Sheet open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <SheetContent data-testid="provider-config-sheet" className="max-w-lg">
        <SheetHeader>
          <SheetTitle>{editing ? '供应商配置' : '添加模型供应商'}</SheetTitle>
          <SheetDescription>
            配置品牌 Logo、服务端点、接口协议与加密凭证；保存后即时生效，无需重启服务。
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="provider-name">供应商名称</FieldLabel>
              <Input
                id="provider-name"
                data-testid="provider-name-input"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="例如 DeepSeek"
              />
            </Field>

            <FieldSet>
              <FieldLegend variant="label">品牌 Logo</FieldLegend>
              <FieldDescription>选择内置品牌 Logo，或填写公网 HTTPS 图片地址。</FieldDescription>
              <FieldGroup className="gap-3">
                <Field orientation="horizontal">
                  <ProviderBrandMark name={form.name || '供应商'} logo={form.logo} />
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    spacing={2}
                    className="flex-wrap"
                    value={selectedLogo}
                    onValueChange={(value) => {
                      if (!value) return;
                      setForm((prev) => ({
                        ...prev,
                        logo: value === 'none' ? '' : value,
                      }));
                    }}
                  >
                    {PROVIDER_LOGO_PRESETS.map((preset) => (
                      <ToggleGroupItem
                        key={preset.value || 'none'}
                        value={preset.value || 'none'}
                        aria-label={`选择 ${preset.label} Logo`}
                        data-testid={`provider-logo-preset-${preset.value ? preset.label.toLowerCase() : 'none'}`}
                      >
                        {preset.value ? (
                          <img
                            src={preset.value}
                            alt=""
                            aria-hidden="true"
                            className="size-4 object-contain"
                          />
                        ) : null}
                        {preset.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>
                <Field>
                  <FieldLabel htmlFor="provider-logo">自定义 Logo 地址</FieldLabel>
                  <Input
                    id="provider-logo"
                    data-testid="provider-logo-input"
                    value={form.logo}
                    onChange={(e) => setForm((prev) => ({ ...prev, logo: e.target.value }))}
                    placeholder="/logos/providers/deepseek.svg 或 https://..."
                  />
                  <FieldDescription>
                    仅支持内置 Logo 路径或 HTTPS 图片地址，服务端保存前会校验格式。
                  </FieldDescription>
                </Field>
              </FieldGroup>
            </FieldSet>

            <Field>
              <FieldLabel htmlFor="provider-protocol">接口协议</FieldLabel>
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
                  <SelectGroup>
                    {PROVIDER_PROTOCOL_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel htmlFor="provider-base-url">Base URL</FieldLabel>
              <Input
                id="provider-base-url"
                data-testid="provider-base-url-input"
                value={form.baseUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, baseUrl: e.target.value }))}
                placeholder="https://api.deepseek.com"
              />
              <FieldDescription>
                自定义 Base URL 仅允许公网 HTTPS 地址，服务端执行 SSRF 校验并记录审计日志。
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="provider-api-key">API Key</FieldLabel>
              <Input
                id="provider-api-key"
                data-testid="provider-api-key-input"
                type="password"
                autoComplete="off"
                value={form.apiKey}
                onChange={(e) => setForm((prev) => ({ ...prev, apiKey: e.target.value }))}
                placeholder={provider?.hasApiKey ? '已配置，留空保持不变' : 'sk-...'}
              />
              <FieldDescription>
                密钥仅在服务端加密存储与解密使用，不会回传前端或写入日志。
              </FieldDescription>
            </Field>
          </FieldGroup>

          <Collapsible className="rounded-lg border px-3 py-2">
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="w-full justify-between">
                高级：服务端密钥环境变量引用（可选）
                <ChevronDown data-icon="inline-end" />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2">
              <Field>
                <FieldLabel htmlFor="provider-env-ref" className="sr-only">
                  服务端密钥环境变量引用
                </FieldLabel>
                <Input
                  id="provider-env-ref"
                  data-testid="provider-env-ref-input"
                  value={form.apiKeyEnvRef}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, apiKeyEnvRef: e.target.value }))
                  }
                  placeholder="DEEPSEEK_API_KEY"
                />
                <FieldDescription>
                  仅保存服务端白名单内的变量名；若已填写上方 API Key，则优先使用加密存储的密钥。
                </FieldDescription>
              </Field>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t px-6 py-3">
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
            {submitting && <Spinner data-icon="inline-start" />}
            {submitting ? '保存中...' : '保存配置'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
