import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Cpu, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { DataTable } from '@/components/composite/DataTable';
import { ErrorState } from '@/components/composite/ErrorState';
import { FormDialog } from '@/components/composite/FormDialog';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { sandboxApi, type SandboxModelConfigViewDto } from './api';

const PRESET_MODELS = ['deepseek-flash', 'deepseek-chat', 'deepseek-reasoner'];

export function SandboxModelsPage() {
  const queryClient = useQueryClient();
  const modelsQuery = useQuery({
    queryKey: ['sandbox', 'models'],
    queryFn: sandboxApi.listModels,
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SandboxModelConfigViewDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SandboxModelConfigViewDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [provider, setProvider] = useState<'deepseek' | 'openai-compatible'>('deepseek');
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com');
  const [modelName, setModelName] = useState('deepseek-flash');
  const [apiKeyEnvRef, setApiKeyEnvRef] = useState('DEEPSEEK_API_KEY');
  const [temperature, setTemperature] = useState('0.2');
  const [maxTokens, setMaxTokens] = useState('2048');

  const allowedEnvRefs = modelsQuery.data?.allowedApiKeyEnvRefs ?? [
    'DEEPSEEK_API_KEY',
    'OPENAI_API_KEY',
    'SANDBOX_MODEL_API_KEY',
  ];

  function openCreate() {
    setEditing(null);
    setName('');
    setProvider('deepseek');
    setBaseUrl('https://api.deepseek.com');
    setModelName('deepseek-flash');
    setApiKeyEnvRef(allowedEnvRefs[0] ?? 'DEEPSEEK_API_KEY');
    setTemperature('0.2');
    setMaxTokens('2048');
    setDialogOpen(true);
  }

  function openEdit(item: SandboxModelConfigViewDto) {
    setEditing(item);
    setName(item.name);
    setProvider(item.provider);
    setBaseUrl(item.baseUrl);
    setModelName(item.model);
    setApiKeyEnvRef(item.apiKeyEnvRef);
    setTemperature(String(item.temperature));
    setMaxTokens(item.maxTokens != null ? String(item.maxTokens) : '');
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!name.trim() || !modelName.trim() || !baseUrl.trim()) {
      toast.error('请填写模型配置名称、模型标识和 Base URL');
      return;
    }
    const parsedTemp = Number(temperature);
    const trimmedTokens = maxTokens.trim();
    const parsedTokens = trimmedTokens ? Number(trimmedTokens) : null;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        provider,
        baseUrl: baseUrl.trim(),
        model: modelName.trim(),
        apiKeyEnvRef,
        temperature: Number.isFinite(parsedTemp) ? parsedTemp : 0.2,
        maxTokens:
          parsedTokens !== null && Number.isFinite(parsedTokens)
            ? Math.round(parsedTokens)
            : null,
      };
      if (editing) {
        await sandboxApi.updateModel(editing.id, payload);
        toast.success(`已更新模型配置「${payload.name}」`);
      } else {
        await sandboxApi.createModel(payload);
        toast.success(`已创建模型配置「${payload.name}」`);
      }
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['sandbox', 'models'] });
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存模型配置失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await sandboxApi.deleteModel(deleteTarget.id);
      toast.success(`已删除模型配置「${deleteTarget.name}」`);
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['sandbox', 'models'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（可能正被 Agent 引用）');
    } finally {
      setDeleting(false);
    }
  }

  const columns: Array<ColumnDef<SandboxModelConfigViewDto>> = [
    {
      accessorKey: 'name',
      header: '配置名称',
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-medium text-[var(--foreground)]">
            <Cpu className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <span>{row.original.name}</span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            {row.original.id}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'model',
      header: '模型与端点',
      cell: ({ row }) => (
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-1.5">
            <Badge variant="primary">{row.original.model}</Badge>
            <Badge>{row.original.provider}</Badge>
          </div>
          <div className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
            {row.original.baseUrl}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'apiKeyEnvRef',
      header: '凭证环境变量引用',
      cell: ({ row }) => (
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-0.5 font-mono text-[11px]">
            <KeyRound className="h-3 w-3 text-[var(--muted-foreground)]" />
            {row.original.apiKeyEnvRef}
          </span>
          <StatusBadge
            status={row.original.apiKeyConfigured ? 'connected' : 'pending'}
            label={row.original.apiKeyConfigured ? '已配置' : '未配置'}
          />
        </div>
      ),
    },
    {
      id: 'params',
      header: '推理参数',
      cell: ({ row }) => (
        <div className="font-mono text-xs text-[var(--muted-foreground)]">
          temp={row.original.temperature} · max={row.original.maxTokens ?? '默认'}
        </div>
      ),
    },
    {
      id: 'actions',
      header: '操作',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => openEdit(row.original)}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-[var(--destructive)] hover:text-[var(--destructive)]"
            onClick={() => setDeleteTarget(row.original)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除
          </Button>
        </div>
      ),
    },
  ];

  return (
    <ContentLayout
      title="模型配置"
      badge={<Badge variant="info">Agent Sandbox</Badge>}
      actions={
        <Button
          type="button"
          size="sm"
          data-testid="sandbox-create-model-btn"
          onClick={openCreate}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          新建模型配置
        </Button>
      }
    >
      {modelsQuery.isError && (
        <ErrorState error={modelsQuery.error} onRetry={() => void modelsQuery.refetch()} />
      )}

      <DataTable
        columns={columns}
        data={modelsQuery.data?.models ?? []}
        searchable
        searchPlaceholder="搜索模型配置名称或模型标识..."
        emptyTitle="暂无模型配置"
        emptyDescription="创建一个可复用的模型配置（默认推荐 deepseek-flash）供 Sandbox Agent 引用。"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '编辑模型配置' : '新建模型配置'}
        description="安全约束：此处仅选择服务端受允许的环境变量名，运行期在服务端安全读取密钥。"
        submitLabel={editing ? '保存修改' : '创建配置'}
        submitting={saving}
        submitDisabled={!name.trim() || !modelName.trim() || !baseUrl.trim()}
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
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：DeepSeek Flash 极速模型"
              />
            </div>
            <div className="space-y-1.5">
              <span className="font-medium">Provider 类型</span>
              <Select
                value={provider}
                onValueChange={(v) => setProvider(v as 'deepseek' | 'openai-compatible')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deepseek">deepseek</SelectItem>
                  <SelectItem value="openai-compatible">openai-compatible</SelectItem>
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
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="deepseek-flash"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PRESET_MODELS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant={modelName === preset ? 'default' : 'outline'}
                  size="sm"
                  className="h-6 px-2 font-mono text-[11px]"
                  onClick={() => setModelName(preset)}
                >
                  {preset}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sb-model-url" className="font-medium">
              API Base URL
            </label>
            <Input
              id="sb-model-url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com"
            />
          </div>

          <div className="space-y-1.5">
            <span className="font-medium">API Key 环境变量引用（白名单受控）</span>
            <Select value={apiKeyEnvRef} onValueChange={setApiKeyEnvRef}>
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
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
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
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
              />
            </div>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="删除模型配置"
        description={
          deleteTarget
            ? `确定删除模型配置「${deleteTarget.name}」吗？若仍有 Agent 引用此配置，服务端将返回 409 冲突保护。`
            : ''
        }
        confirmLabel="确认删除"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </ContentLayout>
  );
}
