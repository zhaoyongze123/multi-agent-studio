import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { ModelDefinitionDto, ModelProviderDto } from '@studio/contracts';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { ErrorState } from '@/components/composite/ErrorState';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  toCreateModelRequest,
  toCreateProviderRequest,
  toUpdateModelRequest,
  toUpdateProviderRequest,
} from './adapters';
import { modelsApi } from './api';
import { AddModelDialog } from './components/AddModelDialog';
import { DefaultModelsTab } from './components/DefaultModelsTab';
import { ModelDetailSheet } from './components/ModelDetailSheet';
import { ProviderAccordion } from './components/ProviderAccordion';
import { ProviderConfigSheet } from './components/ProviderConfigSheet';
import { useAllModelsQuery, useInvalidateModels, useModelProvidersQuery } from './queries';
import {
  MODEL_FORM_REQUIRED_ERROR,
  PROVIDER_FORM_REQUIRED_ERROR,
  isModelFormValid,
  isProviderFormValid,
  type ModelFormValues,
  type ModelProviderFormValues,
} from './schema';

/**
 * 模型管理页面（统一入口）：
 * 按模型供应商组织资源，提供供应商展开、启停、凭证配置、模型管理与默认模型设置。
 * 所有数据来自真实 /api/models 注册表，不使用模拟状态或硬编码凭证。
 */
export function ModelsManagementPage() {
  const [activeTab, setActiveTab] = useState<'list' | 'default'>('list');
  const providersQuery = useModelProvidersQuery();
  const modelsQuery = useAllModelsQuery();
  const { invalidateAll } = useInvalidateModels();

  const mode = providersQuery.data?.mode ?? modelsQuery.data?.mode ?? 'sandbox';
  const providers = providersQuery.data?.providers ?? [];
  const models = modelsQuery.data?.models ?? [];

  const modelsByProvider = useMemo(() => {
    const map = new Map<string, ModelDefinitionDto[]>();
    for (const model of models) {
      const list = map.get(model.providerId) ?? [];
      list.push(model);
      map.set(model.providerId, list);
    }
    return map;
  }, [models]);

  const [configOpen, setConfigOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<ModelProviderDto | null>(null);
  const [providerSaving, setProviderSaving] = useState(false);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [syncingProviderId, setSyncingProviderId] = useState<string | null>(null);
  const [togglingProviderId, setTogglingProviderId] = useState<string | null>(null);

  const [addModelOpen, setAddModelOpen] = useState(false);
  const [addModelProviderId, setAddModelProviderId] = useState<string>('');
  const [modelSaving, setModelSaving] = useState(false);
  const [togglingModelId, setTogglingModelId] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);
  const [detailModel, setDetailModel] = useState<ModelDefinitionDto | null>(null);
  const [deleteProviderTarget, setDeleteProviderTarget] = useState<ModelProviderDto | null>(null);
  const [deleteModelTarget, setDeleteModelTarget] = useState<ModelDefinitionDto | null>(null);

  async function handleSaveProvider(values: ModelProviderFormValues) {
    if (!isProviderFormValid(values)) {
      toast.error(PROVIDER_FORM_REQUIRED_ERROR);
      return;
    }
    setProviderSaving(true);
    try {
      if (editingProvider) {
        await modelsApi.updateProvider(editingProvider.id, toUpdateProviderRequest(values));
        toast.success('供应商配置已更新');
      } else {
        await modelsApi.createProvider(toCreateProviderRequest(values));
        toast.success('供应商已添加');
      }
      setConfigOpen(false);
      setEditingProvider(null);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setProviderSaving(false);
    }
  }

  async function handleToggleProvider(provider: ModelProviderDto) {
    setTogglingProviderId(provider.id);
    try {
      await modelsApi.updateProvider(provider.id, { enabled: !provider.enabled });
      toast.success(provider.enabled ? `已停用供应商：${provider.name}` : `已启用供应商：${provider.name}`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败');
    } finally {
      setTogglingProviderId(null);
    }
  }

  async function handleTestProvider(provider: ModelProviderDto) {
    setTestingProviderId(provider.id);
    try {
      const res = await modelsApi.testProvider(provider.id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '连接测试失败');
    } finally {
      setTestingProviderId(null);
    }
  }

  async function handleSyncProvider(provider: ModelProviderDto) {
    setSyncingProviderId(provider.id);
    try {
      const res = await modelsApi.syncProvider(provider.id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '模型拉取失败');
    } finally {
      setSyncingProviderId(null);
    }
  }

  async function handleCreateModel(values: ModelFormValues) {
    if (!isModelFormValid(values)) {
      toast.error(MODEL_FORM_REQUIRED_ERROR);
      return;
    }
    setModelSaving(true);
    try {
      await modelsApi.createModel(toCreateModelRequest(values));
      toast.success('模型已添加');
      setAddModelOpen(false);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '添加模型失败');
    } finally {
      setModelSaving(false);
    }
  }

  async function handleUpdateModel(model: ModelDefinitionDto, values: ModelFormValues) {
    if (!isModelFormValid(values)) {
      toast.error(MODEL_FORM_REQUIRED_ERROR);
      return;
    }
    setModelSaving(true);
    try {
      await modelsApi.updateModel(model.id, toUpdateModelRequest(values));
      toast.success('模型配置已更新');
      setDetailModel(null);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '更新模型失败');
    } finally {
      setModelSaving(false);
    }
  }

  async function handleToggleModel(model: ModelDefinitionDto) {
    setTogglingModelId(model.id);
    try {
      await modelsApi.updateModel(model.id, { enabled: !model.enabled });
      toast.success(model.enabled ? `已停用模型：${model.name}` : `已启用模型：${model.name}`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败');
    } finally {
      setTogglingModelId(null);
    }
  }

  async function handleSetDefault(model: ModelDefinitionDto) {
    setSettingDefaultId(model.id);
    try {
      await modelsApi.updateModel(model.id, { isDefault: true });
      toast.success(`已将 ${model.name} 设为默认模型`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '设置默认模型失败');
    } finally {
      setSettingDefaultId(null);
    }
  }

  const isLoading = providersQuery.isLoading || modelsQuery.isLoading;
  const isError = providersQuery.isError || modelsQuery.isError;
  const error = providersQuery.error ?? modelsQuery.error;

  return (
    <AdminPageFrame
      title="模型管理"
      badge={
        <Badge variant="outline" className="font-mono text-xs">
          {mode === 'workbench' ? 'Workbench 外部接入' : 'Native 运行模式'}
        </Badge>
      }
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="add-model-btn"
            disabled={providers.length === 0}
            onClick={() => {
              setAddModelProviderId(providers[0]?.id ?? '');
              setAddModelOpen(true);
            }}
          >
            <Plus data-icon="inline-start" />
            添加模型
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="add-provider-btn"
            onClick={() => {
              setEditingProvider(null);
              setConfigOpen(true);
            }}
          >
            <Plus data-icon="inline-start" />
            添加供应商
          </Button>
        </>
      }
    >
      {isError ? (
        <ErrorState
          title="模型管理加载失败"
          error={error}
          onRetry={() => {
            void providersQuery.refetch();
            void modelsQuery.refetch();
          }}
        />
      ) : isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : mode === 'workbench' ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Plus aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>当前外部 Provider 未提供模型管理能力</EmptyTitle>
            <EmptyDescription>
              模型由外部平台管理；如需在平台内配置供应商与模型，请切换到 Native 独立运行模式。
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'list' | 'default')}
          className="flex flex-col gap-4"
        >
          <TabsList>
            <TabsTrigger value="list" data-testid="models-tab-list">
              模型列表 ({models.length})
            </TabsTrigger>
            <TabsTrigger value="default" data-testid="models-tab-default">
              默认模型
            </TabsTrigger>
          </TabsList>

          <TabsContent value="list" className="flex flex-col gap-4">
            {providers.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Plus aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>暂无模型供应商</EmptyTitle>
                  <EmptyDescription>
                    添加模型供应商并配置 API Key 后，即可管理模型与默认模型。
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setEditingProvider(null);
                      setConfigOpen(true);
                    }}
                  >
                    <Plus data-icon="inline-start" />
                    添加供应商
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <ProviderAccordion
                providers={providers}
                modelsByProvider={modelsByProvider}
                testingProviderId={testingProviderId}
                syncingProviderId={syncingProviderId}
                togglingProviderId={togglingProviderId}
                togglingModelId={togglingModelId}
                onOpenConfig={(provider) => {
                  setEditingProvider(provider);
                  setConfigOpen(true);
                }}
                onAddModel={(providerId) => {
                  setAddModelProviderId(providerId);
                  setAddModelOpen(true);
                }}
                onToggleProvider={(provider) => void handleToggleProvider(provider)}
                onTestProvider={(provider) => void handleTestProvider(provider)}
                onSyncProvider={(provider) => void handleSyncProvider(provider)}
                onDeleteProvider={setDeleteProviderTarget}
                onToggleModel={(model) => void handleToggleModel(model)}
                onOpenModel={setDetailModel}
              />
            )}
          </TabsContent>

          <TabsContent value="default">
            <DefaultModelsTab
              models={models}
              settingDefaultId={settingDefaultId}
              onSetDefault={(model) => void handleSetDefault(model)}
            />
          </TabsContent>
        </Tabs>
      )}

      <ProviderConfigSheet
        open={configOpen}
        provider={editingProvider}
        submitting={providerSaving}
        onOpenChange={(open) => {
          setConfigOpen(open);
          if (!open) setEditingProvider(null);
        }}
        onSubmit={(values) => void handleSaveProvider(values)}
      />

      <AddModelDialog
        open={addModelOpen}
        providers={providers}
        defaultProviderId={addModelProviderId}
        submitting={modelSaving}
        onOpenChange={setAddModelOpen}
        onSubmit={(values) => void handleCreateModel(values)}
      />

      <ModelDetailSheet
        model={detailModel}
        submitting={modelSaving}
        onOpenChange={(open) => !open && setDetailModel(null)}
        onSave={(model, values) => void handleUpdateModel(model, values)}
        onDelete={(model) => setDeleteModelTarget(model)}
      />

      <ConfirmDialog
        open={Boolean(deleteProviderTarget)}
        onOpenChange={(open) => !open && setDeleteProviderTarget(null)}
        title="删除模型供应商"
        description={`确定删除供应商「${deleteProviderTarget?.name ?? ''}」及其关联模型？该操作不可恢复。`}
        confirmLabel="删除"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteProviderTarget) return;
          try {
            await modelsApi.deleteProvider(deleteProviderTarget.id);
            toast.success('供应商已删除');
            setDeleteProviderTarget(null);
            await invalidateAll();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : '删除失败');
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteModelTarget)}
        onOpenChange={(open) => !open && setDeleteModelTarget(null)}
        title="删除模型"
        description={`确定删除模型「${deleteModelTarget?.name ?? ''}」？该操作不可恢复。`}
        confirmLabel="删除"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteModelTarget) return;
          try {
            await modelsApi.deleteModel(deleteModelTarget.id);
            toast.success('模型已删除');
            setDeleteModelTarget(null);
            setDetailModel(null);
            await invalidateAll();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : '删除失败');
          }
        }}
      />
    </AdminPageFrame>
  );
}
