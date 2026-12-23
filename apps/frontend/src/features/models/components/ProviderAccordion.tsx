import {
  Activity,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { ModelDefinitionDto, ModelProviderDto } from '@studio/contracts';
import { EmptyState } from '@/components/composite/EmptyState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { getAssetKindLabel } from '@/features/sandbox/asset-kind';
import { ProviderBrandMark, PROVIDER_PROTOCOL_LABELS } from './ProviderBrandMark';

interface ProviderAccordionProps {
  providers: ModelProviderDto[];
  modelsByProvider: Map<string, ModelDefinitionDto[]>;
  testingProviderId: string | null;
  syncingProviderId: string | null;
  togglingProviderId: string | null;
  togglingModelId: string | null;
  onOpenConfig: (provider: ModelProviderDto) => void;
  onAddModel: (providerId: string) => void;
  onToggleProvider: (provider: ModelProviderDto) => void;
  onTestProvider: (provider: ModelProviderDto) => void;
  onSyncProvider: (provider: ModelProviderDto) => void;
  onDeleteProvider: (provider: ModelProviderDto) => void;
  onToggleModel: (model: ModelDefinitionDto) => void;
  onOpenModel: (model: ModelDefinitionDto) => void;
}

function renderHealth(provider: ModelProviderDto) {
  if (provider.status === 'connected') return <StatusBadge status="connected" label="已连通" />;
  if (provider.status === 'error') return <StatusBadge status="failed" label="连接失败" />;
  if (provider.status === 'disabled') return <StatusBadge status="disabled" label="已停用" />;
  return <StatusBadge status="untested" label="未检测" />;
}

/**
 * 模型供应商轻量列表（Accordion）：默认仅展示 Logo、名称、启用/凭证/健康状态，
 * 展开后展示所属模型；API Key、Base URL、协议等配置收纳在配置入口。
 */
export function ProviderAccordion({
  providers,
  modelsByProvider,
  testingProviderId,
  syncingProviderId,
  togglingProviderId,
  togglingModelId,
  onOpenConfig,
  onAddModel,
  onToggleProvider,
  onTestProvider,
  onSyncProvider,
  onDeleteProvider,
  onToggleModel,
  onOpenModel,
}: ProviderAccordionProps) {
  return (
    <Accordion type="multiple" className="space-y-2">
      {providers.map((provider) => {
        const models = modelsByProvider.get(provider.id) ?? [];
        const systemAsset = provider.assetKind === 'system';
        return (
          <AccordionItem key={provider.id} value={provider.id} data-testid={`provider-card-${provider.id}`}>
            <div className="flex items-center gap-2 px-4 py-2.5">
              <AccordionTrigger className="min-w-0 flex-1 gap-3 py-0 hover:no-underline">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <ProviderBrandMark protocol={provider.protocol} name={provider.name} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold">{provider.name}</span>
                      {systemAsset && <Badge variant="info">{getAssetKindLabel('system')}</Badge>}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                      <span>{PROVIDER_PROTOCOL_LABELS[provider.protocol]}</span>
                      <span>·</span>
                      <span>{models.length} 个模型</span>
                    </span>
                  </span>
                </span>
              </AccordionTrigger>

              <div className="flex shrink-0 items-center gap-1.5">
                <span className="hidden items-center gap-1.5 sm:flex">
                  {provider.hasApiKey ? (
                    <StatusBadge status="configured" label="凭证已配置" />
                  ) : (
                    <StatusBadge status="pending" label="未配置凭证" />
                  )}
                  {renderHealth(provider)}
                </span>
                <Switch
                  data-testid={`provider-enable-switch-${provider.id}`}
                  aria-label={`${provider.enabled ? '停用' : '启用'}供应商：${provider.name}`}
                  checked={provider.enabled}
                  disabled={togglingProviderId === provider.id}
                  onCheckedChange={() => onToggleProvider(provider)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={`provider-config-btn-${provider.id}`}
                  onClick={() => onOpenConfig(provider)}
                  className="h-7 gap-1 px-2 text-xs"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">配置</span>
                </Button>
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={`更多操作：${provider.name}`}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem
                      data-testid={`test-provider-${provider.id}`}
                      disabled={testingProviderId === provider.id}
                      onClick={() => onTestProvider(provider)}
                    >
                      <Activity className="mr-2 h-3.5 w-3.5" />
                      {testingProviderId === provider.id ? '测试中...' : '测试连接'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      data-testid={`sync-provider-${provider.id}`}
                      disabled={syncingProviderId === provider.id}
                      onClick={() => onSyncProvider(provider)}
                    >
                      <RefreshCw className="mr-2 h-3.5 w-3.5" />
                      {syncingProviderId === provider.id ? '拉取中...' : '拉取模型'}
                    </DropdownMenuItem>
                    {!systemAsset && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          data-testid={`delete-provider-${provider.id}`}
                          onClick={() => onDeleteProvider(provider)}
                          className="text-[var(--destructive)] focus:text-[var(--destructive)]"
                        >
                          <Trash2 className="mr-2 h-3.5 w-3.5" />
                          删除供应商
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <AccordionContent className="border-t border-[var(--border)] px-4 pt-3">
              {provider.lastError && (
                <p className="mb-2 text-xs text-[var(--destructive)]">
                  最近连接错误：{provider.lastError}
                </p>
              )}
              {models.length === 0 ? (
                <EmptyState
                  title="该供应商暂无模型"
                  description="可手动添加模型，或通过「拉取模型」从供应商模型发现接口同步。"
                  className="border-0 py-6"
                  action={
                    <Button size="sm" variant="outline" onClick={() => onAddModel(provider.id)}>
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      添加模型
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-2">
                  <ul className="divide-y divide-[var(--border)]">
                    {models.map((model) => (
                      <li
                        key={model.id}
                        data-testid={`model-row-${model.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-medium">{model.name}</span>
                            {model.isDefault && <Badge variant="primary">默认</Badge>}
                            {model.assetKind === 'system' && (
                              <Badge variant="info">{getAssetKindLabel('system')}</Badge>
                            )}
                            {model.discovered && <Badge variant="outline">自动发现</Badge>}
                            {!model.enabled && <Badge variant="warning">已停用</Badge>}
                            {!model.configured && <Badge variant="warning">凭证未配置</Badge>}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
                            <span className="font-mono">{model.modelId}</span>
                            <span>·</span>
                            <span>上下文 {model.contextWindow}</span>
                            <span>·</span>
                            <span>
                              {[
                                model.capabilities.tools ? 'Tools' : null,
                                model.capabilities.vision ? 'Vision' : null,
                                model.capabilities.reasoning ? 'Reasoning' : null,
                                model.capabilities.structuredOutput ? 'JSON' : null,
                              ]
                                .filter(Boolean)
                                .join(' / ') || '基础文本'}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Switch
                            data-testid={`model-enable-switch-${model.id}`}
                            aria-label={`${model.enabled ? '停用' : '启用'}模型：${model.name}`}
                            checked={model.enabled}
                            disabled={togglingModelId === model.id}
                            onCheckedChange={() => onToggleModel(model)}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            data-testid={`model-detail-btn-${model.id}`}
                            onClick={() => onOpenModel(model)}
                            className="h-7 px-2 text-xs"
                          >
                            详情
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`add-model-for-provider-${provider.id}`}
                      onClick={() => onAddModel(provider.id)}
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      添加模型
                    </Button>
                  </div>
                </div>
              )}
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
