import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Brain,
  CheckCircle2,
  Cpu,
  Eye,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ModelDefinitionDto,
  ModelPlaygroundResponse,
  ModelProviderDto,
  ModelProviderProtocol,
  ReasoningEffort,
} from '@studio/contracts';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { FormDialog } from '@/components/composite/FormDialog';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { studioApi } from '@/lib/api';

export function ModelsManagementPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'providers' | 'models' | 'playground'>('providers');

  const providersQuery = useQuery({
    queryKey: ['models', 'providers'],
    queryFn: studioApi.listModelProviders,
  });

  const modelsQuery = useQuery({
    queryKey: ['models', 'all'],
    queryFn: () => studioApi.listModels(true),
  });

  const mode = providersQuery.data?.mode ?? modelsQuery.data?.mode ?? 'sandbox';
  const providers = providersQuery.data?.providers ?? [];
  const models = modelsQuery.data?.models ?? [];

  // Provider Dialog state
  const [provDialogOpen, setProvDialogOpen] = useState(false);
  const [editingProv, setEditingProv] = useState<ModelProviderDto | null>(null);
  const [deleteProvTarget, setDeleteProvTarget] = useState<ModelProviderDto | null>(null);
  const [provName, setProvName] = useState('');
  const [provProtocol, setProvProtocol] = useState<ModelProviderProtocol>('openai-compatible');
  const [provBaseUrl, setProvBaseUrl] = useState('https://api.deepseek.com');
  const [provEnvRef, setProvEnvRef] = useState('DEEPSEEK_API_KEY');
  const [provApiKey, setProvApiKey] = useState('');
  const [provSaving, setProvSaving] = useState(false);
  const [testingProvId, setTestingProvId] = useState<string | null>(null);
  const [syncingProvId, setSyncingProvId] = useState<string | null>(null);

  // Model Dialog & filter state
  const [modelSearch, setModelSearch] = useState('');
  const [editingModel, setEditingModel] = useState<ModelDefinitionDto | null>(null);
  const [modelName, setModelName] = useState('');
  const [modelContextWindow, setModelContextWindow] = useState('65536');
  const [capVision, setCapVision] = useState(false);
  const [capTools, setCapTools] = useState(true);
  const [capReasoning, setCapReasoning] = useState(false);
  const [capStructured, setCapStructured] = useState(true);
  const [modelSaving, setModelSaving] = useState(false);
  const [deleteModelTarget, setDeleteModelTarget] = useState<ModelDefinitionDto | null>(null);

  // Playground state
  const [pgModelId, setPgModelId] = useState('');
  const [pgSystemPrompt, setPgSystemPrompt] = useState('你是一个专业、严谨的 AI 助手。');
  const [pgPrompt, setPgPrompt] = useState('请用一句话说明什么是多智能体协作。');
  const [pgTemp, setPgTemp] = useState('0.3');
  const [pgMaxTokens, setPgMaxTokens] = useState('1024');
  const [pgReasoning, setPgReasoning] = useState<ReasoningEffort>('medium');
  const [pgRunning, setPgRunning] = useState(false);
  const [pgResult, setPgResult] = useState<ModelPlaygroundResponse | null>(null);

  const selectedPgModel = useMemo(
    () => models.find((m) => m.id === pgModelId) ?? models.find((m) => m.enabled) ?? models[0] ?? null,
    [models, pgModelId],
  );

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q),
    );
  }, [models, modelSearch]);

  function openCreateProvider() {
    setEditingProv(null);
    setProvName('');
    setProvProtocol('openai-compatible');
    setProvBaseUrl('https://api.openai.com/v1');
    setProvEnvRef('OPENAI_API_KEY');
    setProvApiKey('');
    setProvDialogOpen(true);
  }

  function openEditProvider(p: ModelProviderDto) {
    setEditingProv(p);
    setProvName(p.name);
    setProvProtocol(p.protocol);
    setProvBaseUrl(p.baseUrl);
    setProvEnvRef(p.apiKeyEnvRef);
    setProvApiKey('');
    setProvDialogOpen(true);
  }

  async function handleSaveProvider() {
    if (!provName.trim() || !provBaseUrl.trim()) {
      toast.error('请填写供应商名称和 Base URL');
      return;
    }
    setProvSaving(true);
    try {
      if (editingProv) {
        await studioApi.updateModelProvider(editingProv.id, {
          name: provName.trim(),
          protocol: provProtocol,
          baseUrl: provBaseUrl.trim(),
          apiKeyEnvRef: provEnvRef.trim(),
          ...(provApiKey.trim() ? { apiKey: provApiKey.trim() } : {}),
        });
        toast.success('供应商配置已更新');
      } else {
        await studioApi.createModelProvider({
          name: provName.trim(),
          protocol: provProtocol,
          baseUrl: provBaseUrl.trim(),
          apiKeyEnvRef: provEnvRef.trim() || 'CUSTOM_API_KEY',
          ...(provApiKey.trim() ? { apiKey: provApiKey.trim() } : {}),
        });
        toast.success('供应商已添加');
      }
      setProvDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['models'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setProvSaving(false);
    }
  }

  async function handleTestProvider(p: ModelProviderDto) {
    setTestingProvId(p.id);
    try {
      const res = await studioApi.testModelProvider(p.id);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      await queryClient.invalidateQueries({ queryKey: ['models', 'providers'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '连通性测试失败');
    } finally {
      setTestingProvId(null);
    }
  }

  async function handleSyncProvider(p: ModelProviderDto) {
    setSyncingProvId(p.id);
    try {
      const res = await studioApi.syncModelProvider(p.id);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      await queryClient.invalidateQueries({ queryKey: ['models'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '模型同步失败');
    } finally {
      setSyncingProvId(null);
    }
  }

  function openEditModel(m: ModelDefinitionDto) {
    setEditingModel(m);
    setModelName(m.name);
    setModelContextWindow(String(m.contextWindow));
    setCapVision(m.capabilities.vision);
    setCapTools(m.capabilities.tools);
    setCapReasoning(m.capabilities.reasoning);
    setCapStructured(m.capabilities.structuredOutput);
  }

  async function handleSaveModel() {
    if (!editingModel) return;
    setModelSaving(true);
    try {
      await studioApi.updateModel(editingModel.id, {
        name: modelName.trim() || editingModel.name,
        contextWindow: Math.max(1024, Number(modelContextWindow) || 65536),
        capabilities: {
          vision: capVision,
          tools: capTools,
          reasoning: capReasoning,
          structuredOutput: capStructured,
        },
      });
      toast.success('模型能力已更新');
      setEditingModel(null);
      await queryClient.invalidateQueries({ queryKey: ['models'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '更新失败');
    } finally {
      setModelSaving(false);
    }
  }

  async function handleToggleModelEnabled(m: ModelDefinitionDto) {
    try {
      await studioApi.updateModel(m.id, { enabled: !m.enabled });
      await queryClient.invalidateQueries({ queryKey: ['models'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败');
    }
  }

  async function handleRunPlayground() {
    if (!selectedPgModel) return;
    if (!pgPrompt.trim()) {
      toast.error('请输入调试指令');
      return;
    }
    setPgRunning(true);
    try {
      const res = await studioApi.runModelPlayground({
        modelId: selectedPgModel.id,
        systemPrompt: pgSystemPrompt.trim() || undefined,
        prompt: pgPrompt.trim(),
        temperature: Number.isFinite(Number(pgTemp)) ? Number(pgTemp) : 0.3,
        maxTokens: Number.isFinite(Number(pgMaxTokens)) ? Number(pgMaxTokens) : 1024,
        ...(selectedPgModel.capabilities.reasoning ? { reasoningEffort: pgReasoning } : {}),
      });
      setPgResult(res);
      if (!res.ok && res.error) {
        toast.error(res.error);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '模型调试失败');
    } finally {
      setPgRunning(false);
    }
  }

  return (
    <ContentLayout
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
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-[var(--muted-foreground)]">
              {mode === 'workbench'
                ? '当前处于 Workbench 生产模式，供应商凭证由平台统一托管，此处仅作只读展示。'
                : '配置模型服务连接、API Key 引用与模型动态发现，密钥不返回前端。'}
            </div>
            {mode === 'sandbox' && (
              <Button size="sm" onClick={openCreateProvider} data-testid="add-provider-btn">
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                添加供应商
              </Button>
            )}
          </div>

          {providersQuery.isError ? (
            <ErrorState
              title="供应商加载失败"
              error={providersQuery.error}
              onRetry={() => void providersQuery.refetch()}
            />
          ) : providers.length === 0 ? (
            <EmptyState title="暂无模型供应商" description="请先添加模型服务供应商。" />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {providers.map((p) => (
                <Card key={p.id} data-testid={`provider-card-${p.id}`} className="flex flex-col">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="truncate text-sm">{p.name}</CardTitle>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                          {p.baseUrl}
                        </div>
                      </div>
                      <StatusBadge
                        status={
                          p.status === 'connected'
                            ? 'succeeded'
                            : p.status === 'error'
                              ? 'failed'
                              : 'pending'
                        }
                      />
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-3 text-xs">
                    <div className="space-y-1 text-[var(--muted-foreground)]">
                      <div>协议：{p.protocol}</div>
                      <div>
                        密钥：{p.apiKeyEnvRef}（{p.hasApiKey ? '已就绪' : '未配置'}）
                      </div>
                      {p.lastError && (
                        <div className="line-clamp-2 text-[var(--destructive)]">{p.lastError}</div>
                      )}
                    </div>
                    {mode === 'sandbox' && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={testingProvId === p.id}
                          onClick={() => void handleTestProvider(p)}
                          data-testid={`test-provider-${p.id}`}
                          className="h-7 px-2 text-xs"
                        >
                          <Activity className="mr-1 h-3 w-3" />
                          {testingProvId === p.id ? '测试中...' : '连通测试'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={syncingProvId === p.id}
                          onClick={() => void handleSyncProvider(p)}
                          data-testid={`sync-provider-${p.id}`}
                          className="h-7 px-2 text-xs"
                        >
                          <RefreshCw className="mr-1 h-3 w-3" />
                          {syncingProvId === p.id ? '同步中...' : '同步模型'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditProvider(p)}
                          className="h-7 w-7 p-0"
                          aria-label="编辑供应商"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteProvTarget(p)}
                          className="h-7 w-7 p-0 text-[var(--destructive)]"
                          aria-label="删除供应商"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="models" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              <Input
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="搜索模型名称或 ID..."
                data-testid="models-search-input"
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            {filteredModels.map((m) => (
              <Card key={m.id} data-testid={`model-row-${m.id}`} className="p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Cpu className="h-4 w-4 text-[var(--primary)]" />
                      <span className="text-sm font-medium">{m.name}</span>
                      <span className="font-mono text-xs text-[var(--muted-foreground)]">{m.id}</span>
                      {m.isDefault && <Badge variant="secondary">默认</Badge>}
                      {m.discovered && <Badge variant="outline">官方发现</Badge>}
                      {!m.configured && (
                        <Badge variant="outline" className="text-[var(--muted-foreground)]">
                          未配置密钥
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                      <span>{m.providerName}</span>
                      <span>·</span>
                      <span>上下文 {m.contextWindow.toLocaleString('zh-CN')}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        {m.capabilities.vision && (
                          <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                            <Eye className="h-2.5 w-2.5" />
                            视觉
                          </Badge>
                        )}
                        {m.capabilities.tools && (
                          <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                            <Wrench className="h-2.5 w-2.5" />
                            工具
                          </Badge>
                        )}
                        {m.capabilities.reasoning && (
                          <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                            <Brain className="h-2.5 w-2.5" />
                            推理
                          </Badge>
                        )}
                      </span>
                    </div>
                  </div>

                  {mode === 'sandbox' && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={m.enabled ? 'default' : 'outline'}
                        onClick={() => void handleToggleModelEnabled(m)}
                        className="h-7 px-2.5 text-xs"
                      >
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        {m.enabled ? '已启用' : '已禁用'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditModel(m)}
                        className="h-7 px-2 text-xs"
                      >
                        配置能力
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeleteModelTarget(m)}
                        className="h-7 w-7 p-0 text-[var(--destructive)]"
                        aria-label="删除模型"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="playground" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-3 p-4 lg:col-span-1">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">选择模型</label>
                <Select
                  value={selectedPgModel?.id ?? ''}
                  onValueChange={(v) => setPgModelId(v)}
                >
                  <SelectTrigger data-testid="playground-model-select" className="h-8 text-xs">
                    <SelectValue placeholder="选择调试模型" />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} ({m.providerName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Temperature</label>
                  <Input
                    value={pgTemp}
                    onChange={(e) => setPgTemp(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Max Tokens</label>
                  <Input
                    value={pgMaxTokens}
                    onChange={(e) => setPgMaxTokens(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              {selectedPgModel?.capabilities.reasoning && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">思考程度</label>
                  <Select
                    value={pgReasoning}
                    onValueChange={(v) => setPgReasoning(v as ReasoningEffort)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium">System Prompt</label>
                <Textarea
                  value={pgSystemPrompt}
                  onChange={(e) => setPgSystemPrompt(e.target.value)}
                  rows={3}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">测试输入</label>
                <Textarea
                  value={pgPrompt}
                  onChange={(e) => setPgPrompt(e.target.value)}
                  rows={3}
                  data-testid="playground-prompt-input"
                  className="text-xs"
                />
              </div>

              <Button
                onClick={() => void handleRunPlayground()}
                disabled={pgRunning || !selectedPgModel}
                data-testid="playground-run-btn"
                className="w-full"
              >
                <Play className="mr-1.5 h-3.5 w-3.5" />
                {pgRunning ? '运行中...' : '运行测试'}
              </Button>
            </Card>

            <div className="space-y-3 lg:col-span-2">
              <div className="grid grid-cols-3 gap-3">
                <Card className="p-3">
                  <div className="text-[11px] text-[var(--muted-foreground)]">首 Token 延迟</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {pgResult?.ttftMs != null ? `${pgResult.ttftMs} ms` : '--'}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-[var(--muted-foreground)]">总响应耗时</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {pgResult ? `${pgResult.durationMs} ms` : '--'}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-[var(--muted-foreground)]">Token 用量</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {pgResult?.usage ? pgResult.usage.totalTokens : '--'}
                  </div>
                </Card>
              </div>

              <Card className="min-h-[260px] p-4">
                <div className="mb-2 text-xs font-medium text-[var(--muted-foreground)]">
                  模型响应输出
                </div>
                {pgResult ? (
                  pgResult.ok ? (
                    <div className="space-y-3">
                      {pgResult.reasoningContent && (
                        <details className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3 text-xs text-[var(--muted-foreground)]">
                          <summary className="cursor-pointer font-medium text-[var(--foreground)]">
                            思考过程
                          </summary>
                          <pre className="mt-2 whitespace-pre-wrap leading-relaxed">
                            {pgResult.reasoningContent}
                          </pre>
                        </details>
                      )}
                      <pre className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--foreground)]">
                        {pgResult.content}
                      </pre>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 p-3 text-xs text-[var(--destructive)]">
                      {pgResult.error || '调用失败'}
                    </div>
                  )
                ) : (
                  <div className="flex h-44 items-center justify-center text-xs text-[var(--muted-foreground)]">
                    点击左侧「运行测试」发起真实模型调试请求
                  </div>
                )}
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <FormDialog
        open={provDialogOpen}
        onOpenChange={setProvDialogOpen}
        title={editingProv ? '编辑模型供应商' : '添加模型供应商'}
        submitLabel="保存"
        submitting={provSaving}
        onSubmit={() => void handleSaveProvider()}
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">供应商名称</label>
            <Input value={provName} onChange={(e) => setProvName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">协议类型</label>
            <Select
              value={provProtocol}
              onValueChange={(v) => setProvProtocol(v as ModelProviderProtocol)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="openai-compatible">OpenAI Compatible</SelectItem>
                <SelectItem value="deepseek">DeepSeek</SelectItem>
                <SelectItem value="openai">OpenAI</SelectItem>
                <SelectItem value="anthropic">Anthropic</SelectItem>
                <SelectItem value="google">Google Gemini</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Base URL</label>
            <Input value={provBaseUrl} onChange={(e) => setProvBaseUrl(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">API Key 环境变量引用</label>
            <Input value={provEnvRef} onChange={(e) => setProvEnvRef(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">本地密钥（可选，不返回前端）</label>
            <Input
              type="password"
              value={provApiKey}
              onChange={(e) => setProvApiKey(e.target.value)}
              placeholder={editingProv?.hasApiKey ? '已配置，留空保持不变' : 'sk-...'}
            />
          </div>
        </div>
      </FormDialog>

      <FormDialog
        open={Boolean(editingModel)}
        onOpenChange={(open) => !open && setEditingModel(null)}
        title={`配置模型能力 · ${editingModel?.id ?? ''}`}
        submitLabel="保存"
        submitting={modelSaving}
        onSubmit={() => void handleSaveModel()}
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">显示名称</label>
            <Input value={modelName} onChange={(e) => setModelName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">上下文窗口</label>
            <Input
              value={modelContextWindow}
              onChange={(e) => setModelContextWindow(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox checked={capVision} onCheckedChange={(v) => setCapVision(Boolean(v))} />
              <span>支持多模态视觉</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox checked={capTools} onCheckedChange={(v) => setCapTools(Boolean(v))} />
              <span>支持工具调用</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={capReasoning}
                onCheckedChange={(v) => setCapReasoning(Boolean(v))}
              />
              <span>支持深度思考</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={capStructured}
                onCheckedChange={(v) => setCapStructured(Boolean(v))}
              />
              <span>支持结构化输出</span>
            </label>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteProvTarget)}
        onOpenChange={(open) => !open && setDeleteProvTarget(null)}
        title="删除模型供应商"
        description={`确定删除供应商「${deleteProvTarget?.name ?? ''}」及其关联模型？`}
        confirmLabel="删除"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteProvTarget) return;
          await studioApi.deleteModelProvider(deleteProvTarget.id);
          setDeleteProvTarget(null);
          await queryClient.invalidateQueries({ queryKey: ['models'] });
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
          await studioApi.deleteModel(deleteModelTarget.id);
          setDeleteModelTarget(null);
          await queryClient.invalidateQueries({ queryKey: ['models'] });
        }}
      />
    </ContentLayout>
  );
}
