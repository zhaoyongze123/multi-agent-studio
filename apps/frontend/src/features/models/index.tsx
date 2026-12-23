import { useState } from 'react';
import { Server } from 'lucide-react';
import { toast } from 'sonner';
import type { ModelDefinitionDto, ModelProviderDto } from '@studio/contracts';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toCreateProviderRequest, toUpdateModelRequest, toUpdateProviderRequest } from './adapters';
import { modelsApi } from './api';
import { ModelCapabilityDialog } from './components/ModelCapabilityDialog';
import { ModelsTab } from './components/ModelsTab';
import { PlaygroundTab } from './components/PlaygroundTab';
import { ProviderFormDialog } from './components/ProviderFormDialog';
import { ProvidersTab } from './components/ProvidersTab';
import { useAllModelsQuery, useInvalidateModels, useModelProvidersQuery } from './queries';
import {
  PROVIDER_FORM_REQUIRED_ERROR,
  isProviderFormValid,
  type ModelCapabilityFormValues,
  type ModelProviderFormValues,
} from './schema';

/**
 * 模型管理页面：聚合供应商配置、模型列表与 Playground 三个标签页。
 * 页面入口负责查询、业务操作与弹窗编排，展示与表单状态由 components 承担。
 */
export function ModelsManagementPage() {
  const [activeTab, setActiveTab] = useState<'providers' | 'models' | 'playground'>('providers');

  const providersQuery = useModelProvidersQuery();
  const modelsQuery = useAllModelsQuery();
  const { invalidateModels, invalidateProviders } = useInvalidateModels();

  const mode = providersQuery.data?.mode ?? modelsQuery.data?.mode ?? 'sandbox';
  const providers = providersQuery.data?.providers ?? [];
  const models = modelsQuery.data?.models ?? [];

  const [provDialogOpen, setProvDialogOpen] = useState(false);
  const [editingProv, setEditingProv] = useState<ModelProviderDto | null>(null);
  const [deleteProvTarget, setDeleteProvTarget] = useState<ModelProviderDto | null>(null);
  const [provSaving, setProvSaving] = useState(false);
  const [testingProvId, setTestingProvId] = useState<string | null>(null);
  const [syncingProvId, setSyncingProvId] = useState<string | null>(null);

  const [editingModel, setEditingModel] = useState<ModelDefinitionDto | null>(null);
  const [modelSaving, setModelSaving] = useState(false);
  const [deleteModelTarget, setDeleteModelTarget] = useState<ModelDefinitionDto | null>(null);

  async function handleSaveProvider(values: ModelProviderFormValues) {
    if (!isProviderFormValid(values)) {
      toast.error(PROVIDER_FORM_REQUIRED_ERROR);
      return;
    }
    setProvSaving(true);
    try {
      if (editingProv) {
        await modelsApi.updateProvider(editingProv.id, toUpdateProviderRequest(values));
        toast.success('供应商配置已更新');
      } else {
        await modelsApi.createProvider(toCreateProviderRequest(values));
        toast.success('供应商已添加');
      }
      setProvDialogOpen(false);
      await invalidateModels();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setProvSaving(false);
    }
  }

  async function handleTestProvider(p: ModelProviderDto) {
    setTestingProvId(p.id);
    try {
      const res = await modelsApi.testProvider(p.id);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      await invalidateProviders();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '连通性测试失败');
    } finally {
      setTestingProvId(null);
    }
  }

  async function handleSyncProvider(p: ModelProviderDto) {
    setSyncingProvId(p.id);
    try {
      const res = await modelsApi.syncProvider(p.id);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      await invalidateModels();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '模型同步失败');
    } finally {
      setSyncingProvId(null);
    }
  }

  async function handleSaveModel(model: ModelDefinitionDto, values: ModelCapabilityFormValues) {
    setModelSaving(true);
    try {
      await modelsApi.updateModel(model.id, toUpdateModelRequest(model, values));
      toast.success('模型能力已更新');
      setEditingModel(null);
      await invalidateModels();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '更新失败');
    } finally {
      setModelSaving(false);
    }
  }

  async function handleToggleModelEnabled(m: ModelDefinitionDto) {
    try {
      await modelsApi.updateModel(m.id, { enabled: !m.enabled });
      await invalidateModels();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败');
    }
  }

  return (
    <AdminPageFrame
      title="模型管理"
      actions={
        <Badge variant="outline" className="gap-1.5 font-mono text-xs">
          <Server className="h-3.5 w-3.5" />
          {mode === 'workbench' ? 'Workbench 托管模式' : 'Sandbox 运行模式'}
        </Badge>
      }
    >
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'providers' | 'models' | 'playground')}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="providers" data-testid="models-tab-providers">
            模型供应商 ({providers.length})
          </TabsTrigger>
          <TabsTrigger value="models" data-testid="models-tab-list">
            模型列表 ({models.length})
          </TabsTrigger>
          <TabsTrigger value="playground" data-testid="models-tab-playground">
            模型 Playground
          </TabsTrigger>
        </TabsList>

        <TabsContent value="providers" className="space-y-4">
          <ProvidersTab
            mode={mode}
            providers={providers}
            isError={providersQuery.isError}
            error={providersQuery.error}
            onRetry={() => void providersQuery.refetch()}
            testingProvId={testingProvId}
            syncingProvId={syncingProvId}
            onCreate={() => {
              setEditingProv(null);
              setProvDialogOpen(true);
            }}
            onEdit={(p) => {
              setEditingProv(p);
              setProvDialogOpen(true);
            }}
            onDelete={setDeleteProvTarget}
            onTest={(p) => void handleTestProvider(p)}
            onSync={(p) => void handleSyncProvider(p)}
          />
        </TabsContent>

        <TabsContent value="models" className="space-y-4">
          <ModelsTab
            mode={mode}
            models={models}
            onToggleEnabled={(m) => void handleToggleModelEnabled(m)}
            onEdit={setEditingModel}
            onDelete={setDeleteModelTarget}
          />
        </TabsContent>

        <TabsContent value="playground" className="space-y-4">
          <PlaygroundTab models={models} />
        </TabsContent>
      </Tabs>

      <ProviderFormDialog
        open={provDialogOpen}
        editingProvider={editingProv}
        submitting={provSaving}
        onOpenChange={setProvDialogOpen}
        onSubmit={(values) => void handleSaveProvider(values)}
      />

      <ModelCapabilityDialog
        model={editingModel}
        submitting={modelSaving}
        onClose={() => setEditingModel(null)}
        onSubmit={(model, values) => void handleSaveModel(model, values)}
      />

      <ConfirmDialog
        open={Boolean(deleteProvTarget)}
        onOpenChange={(open) => !open && setDeleteProvTarget(null)}
        title="删除模型供应商"
        description={`确定删除供应商「${deleteProvTarget?.name ?? ''}」及其关联模型？`}
        confirmLabel="删除"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteProvTarget) return;
          await modelsApi.deleteProvider(deleteProvTarget.id);
          setDeleteProvTarget(null);
          await invalidateModels();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteModelTarget)}
        onOpenChange={(open) => !open && setDeleteModelTarget(null)}
        title="删除模型"
        description={`确定删除模型「${deleteModelTarget?.name ?? ''}」？`}
        confirmLabel="删除"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteModelTarget) return;
          await modelsApi.deleteModel(deleteModelTarget.id);
          setDeleteModelTarget(null);
          await invalidateModels();
        }}
      />
    </AdminPageFrame>
  );
}
