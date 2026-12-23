import { Activity, MoreHorizontal, Plus, RefreshCw, Settings2, Trash2 } from 'lucide-react';
import type { ModelDefinitionDto, ModelProviderDto } from '@studio/contracts';
import { StatusBadge } from '@/components/composite/StatusBadge';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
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
    <Accordion type="multiple" className="flex flex-col gap-2">
      {providers.map((provider) => {
        const models = modelsByProvider.get(provider.id) ?? [];
        const systemAsset = provider.assetKind === 'system';
        return (
          <AccordionItem
            key={provider.id}
            value={provider.id}
            data-testid={`provider-card-${provider.id}`}
            className="rounded-lg border px-4 last:border-b"
          >
            <div className="flex items-center gap-2 py-2">
              <AccordionTrigger className="min-w-0 flex-1 items-center gap-3 py-0 hover:no-underline">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <ProviderBrandMark name={provider.name} logo={provider.logo} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold">{provider.name}</span>
                      {systemAsset && <Badge variant="info">{getAssetKindLabel('system')}</Badge>}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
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
                >
                  <Settings2 data-icon="inline-start" />
                  <span className="hidden sm:inline">配置</span>
                </Button>
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`更多操作：${provider.name}`}
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        data-testid={`test-provider-${provider.id}`}
                        disabled={testingProviderId === provider.id}
                        onClick={() => onTestProvider(provider)}
                      >
                        <Activity />
                        {testingProviderId === provider.id ? '测试中...' : '测试连接'}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        data-testid={`sync-provider-${provider.id}`}
                        disabled={syncingProviderId === provider.id}
                        onClick={() => onSyncProvider(provider)}
                      >
                        <RefreshCw />
                        {syncingProviderId === provider.id ? '拉取中...' : '拉取模型'}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                    {!systemAsset && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                          <DropdownMenuItem
                            data-testid={`delete-provider-${provider.id}`}
                            onClick={() => onDeleteProvider(provider)}
                            variant="destructive"
                          >
                            <Trash2 />
                            删除供应商
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <AccordionContent className="border-t px-0 pb-3">
              {provider.lastError && (
                <p className="mb-2 text-xs text-destructive">最近连接错误：{provider.lastError}</p>
              )}
              {models.length === 0 ? (
                <Empty className="border-0 p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Plus aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>该供应商暂无模型</EmptyTitle>
                    <EmptyDescription>
                      可手动添加模型，或通过「拉取模型」从供应商模型发现接口同步。
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button size="sm" variant="outline" onClick={() => onAddModel(provider.id)}>
                      <Plus data-icon="inline-start" />
                      添加模型
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : (
                <div className="flex flex-col gap-2">
                  <ul className="divide-y divide-border">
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
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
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
                      <Plus data-icon="inline-start" />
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
