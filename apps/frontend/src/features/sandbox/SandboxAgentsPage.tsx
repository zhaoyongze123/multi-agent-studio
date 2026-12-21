import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  BookOpen,
  Bot,
  CheckCircle2,
  Cpu,
  History,
  PauseCircle,
  Pencil,
  Play,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ResourceAvatarDto, ResourceLifecycleStatus } from '@studio/contracts';
import { AvatarPicker } from '@/components/composite/AvatarPicker';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatFullTimestamp } from '@/lib/format-time';
import { cn } from '@/lib/utils';
import { sandboxApi, type SandboxAgentConfigDto } from './api';

type AgentStatusFilter = 'all' | ResourceLifecycleStatus;

const AGENT_STATUS_FILTERS: Array<{ value: AgentStatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'published', label: '已发布' },
  { value: 'draft', label: '草稿' },
  { value: 'disabled', label: '已停用' },
  { value: 'archived', label: '已归档' },
];

function resolveAgentStatus(agent: SandboxAgentConfigDto): ResourceLifecycleStatus {
  if (agent.status) return agent.status;
  return agent.enabled ? 'published' : 'disabled';
}

function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export function SandboxAgentsPage() {
  const queryClient = useQueryClient();
  const agentsQuery = useQuery({
    queryKey: ['sandbox', 'agents'],
    queryFn: sandboxApi.listAgents,
  });
  const modelsQuery = useQuery({
    queryKey: ['sandbox', 'models'],
    queryFn: sandboxApi.listModels,
  });
  const skillsQuery = useQuery({
    queryKey: ['sandbox', 'skills'],
    queryFn: sandboxApi.listSkills,
  });
  const connectorsQuery = useQuery({
    queryKey: ['sandbox', 'connectors'],
    queryFn: sandboxApi.listConnectors,
  });

  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<AgentStatusFilter>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  const [editing, setEditing] = useState<SandboxAgentConfigDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SandboxAgentConfigDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Editable fields
  const [agentId, setAgentId] = useState('');
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [avatar, setAvatar] = useState<ResourceAvatarDto | null>(null);
  const [category, setCategory] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [modelConfigId, setModelConfigId] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [connectorIds, setConnectorIds] = useState<string[]>([]);
  const [allowedToolNames, setAllowedToolNames] = useState<string[]>([]);
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [suggestedPrompts, setSuggestedPrompts] = useState<string[]>([]);
  const [newPromptText, setNewPromptText] = useState('');
  const [publishNote, setPublishNote] = useState('');

  const models = modelsQuery.data?.models ?? [];
  const skills = skillsQuery.data?.skills ?? [];
  const connectors = connectorsQuery.data?.connectors ?? [];
  const agents = agentsQuery.data?.agents ?? [];

  const modelMap = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const selectedModel = modelMap.get(modelConfigId);

  const availableToolsForSelectedConnectors = useMemo(() => {
    const selectedSet = new Set(connectorIds);
    return connectors
      .filter((c) => selectedSet.has(c.id))
      .flatMap((c) => c.tools.map((tool) => ({ ...tool, connectorName: c.name })));
  }, [connectors, connectorIds]);

  function openCreate() {
    const defaultModel = models[0]?.id ?? '';
    setEditing(null);
    setActiveTab('basic');
    setAgentId('');
    setName('');
    setSummary('');
    setDescription('');
    setAvatar({ kind: 'preset', presetIcon: 'sparkles', colorTone: 'blue' });
    setCategory('专业智能体');
    setTagsText('');
    setModelConfigId(defaultModel);
    setSystemPrompt(
      '你是企业多智能体协作平台中的专业智能体。请严格基于已授权工具获取的事实信息分析问题，给出结构化、可执行的中文结论。',
    );
    setSkillIds([]);
    setConnectorIds([]);
    setAllowedToolNames([]);
    setWelcomeMessage('');
    setSuggestedPrompts([]);
    setNewPromptText('');
    setPublishNote('');
    setDrawerOpen(true);
  }

  function openEdit(agent: SandboxAgentConfigDto, initialTab = 'basic') {
    setEditing(agent);
    setActiveTab(initialTab);
    setAgentId(agent.id);
    setName(agent.name);
    setSummary(agent.summary ?? '');
    setDescription(agent.description);
    setAvatar(agent.avatar ?? null);
    setCategory(agent.category ?? '');
    setTagsText((agent.tags ?? []).join(', '));
    setModelConfigId(agent.modelConfigId);
    setSystemPrompt(agent.systemPrompt);
    setSkillIds([...agent.skillIds]);
    setConnectorIds([...agent.connectorIds]);
    setAllowedToolNames([...agent.allowedToolNames]);
    setWelcomeMessage(agent.welcomeMessage ?? '');
    setSuggestedPrompts([...(agent.suggestedPrompts ?? [])]);
    setNewPromptText('');
    setPublishNote('');
    setDrawerOpen(true);
  }

  function toggleSkill(id: string) {
    setSkillIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleConnector(id: string) {
    setConnectorIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      const allowedSet = new Set(
        connectors.filter((c) => next.includes(c.id)).flatMap((c) => c.tools.map((t) => t.name)),
      );
      setAllowedToolNames((curr) => curr.filter((t) => allowedSet.has(t)));
      return next;
    });
  }

  function toggleTool(toolName: string) {
    setAllowedToolNames((prev) =>
      prev.includes(toolName) ? prev.filter((x) => x !== toolName) : [...prev, toolName],
    );
  }

  function addSuggestedPrompt() {
    const trimmed = newPromptText.trim();
    if (!trimmed) return;
    if (!suggestedPrompts.includes(trimmed)) {
      setSuggestedPrompts((prev) => [...prev, trimmed]);
    }
    setNewPromptText('');
  }

  async function refreshAgents(updated?: SandboxAgentConfigDto) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sandbox', 'agents'] }),
      queryClient.invalidateQueries({ queryKey: ['agents'] }),
      queryClient.invalidateQueries({ queryKey: ['system-status'] }),
    ]);
    if (updated) setEditing(updated);
  }

  async function handleSave() {
    if (!name.trim() || !modelConfigId || !systemPrompt.trim()) {
      toast.error('请填写 Agent 名称、模型配置和系统提示词');
      return;
    }
    setSaving(true);
    try {
      const currentStatus = editing ? resolveAgentStatus(editing) : 'published';
      const payload = {
        ...(agentId.trim() && !editing ? { id: agentId.trim() } : {}),
        name: name.trim(),
        summary: summary.trim(),
        description: description.trim(),
        avatar,
        category: category.trim(),
        tags: parseTags(tagsText),
        enabled: currentStatus === 'published',
        modelConfigId,
        systemPrompt: systemPrompt.trim(),
        skillIds,
        connectorIds,
        allowedToolNames,
        welcomeMessage: welcomeMessage.trim(),
        suggestedPrompts,
      };
      if (editing) {
        const res = await sandboxApi.updateAgent(editing.id, payload);
        toast.success(
          resolveAgentStatus(res.agent) === 'published'
            ? `已保存「${res.agent.name}」草稿修改（发布新版本后锁定版本快照）`
            : `已更新 Agent「${res.agent.name}」`,
        );
        await refreshAgents(res.agent);
      } else {
        const res = await sandboxApi.createAgent({
          ...payload,
          status: 'draft',
          enabled: false,
        });
        toast.success(`已创建草稿 Agent「${res.agent.name}」，发布后可供 Studio 引用`);
        await refreshAgents(res.agent);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存 Agent 失败');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishAgent() {
    if (!editing) return;
    setLifecycleBusy(true);
    try {
      await sandboxApi.updateAgent(editing.id, {
        name: name.trim(),
        summary: summary.trim(),
        description: description.trim(),
        avatar,
        category: category.trim(),
        tags: parseTags(tagsText),
        modelConfigId,
        systemPrompt: systemPrompt.trim(),
        skillIds,
        connectorIds,
        allowedToolNames,
        welcomeMessage: welcomeMessage.trim(),
        suggestedPrompts,
      });
      const res = await sandboxApi.publishAgent(editing.id, publishNote.trim() || undefined);
      setPublishNote('');
      toast.success(`已发布 Agent v${res.agent.publishedVersion ?? res.agent.version ?? 1}`);
      await refreshAgents(res.agent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发布失败');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleLifecycle(agent: SandboxAgentConfigDto, action: 'disable' | 'archive' | 'restore') {
    setLifecycleBusy(true);
    try {
      const res =
        action === 'disable'
          ? await sandboxApi.disableAgent(agent.id)
          : action === 'archive'
            ? await sandboxApi.archiveAgent(agent.id)
            : await sandboxApi.restoreAgent(agent.id);
      const label =
        action === 'disable'
          ? `已停用「${agent.name}」`
          : action === 'archive'
            ? `已归档「${agent.name}」`
            : `已恢复启用「${agent.name}」`;
      toast.success(label);
      await refreshAgents(editing?.id === agent.id ? res.agent : undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败（该 Agent 可能仍被应用或工作流引用）');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await sandboxApi.deleteAgent(deleteTarget.id);
      toast.success(`已删除 Agent「${deleteTarget.name}」`);
      if (editing?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setEditing(null);
      }
      setDeleteTarget(null);
      await refreshAgents();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（可能正被应用或工作流引用）');
    } finally {
      setDeleting(false);
    }
  }

  const filtered = agents.filter((ag) => {
    const st = resolveAgentStatus(ag);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      ag.name.toLowerCase().includes(q) ||
      ag.id.toLowerCase().includes(q) ||
      (ag.summary ?? '').toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q) ||
      (ag.category ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <ContentLayout
      title="Agent 配置"
      badge={<Badge variant="info">Agent Sandbox</Badge>}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索 Agent 名称或 ID..."
              className="pl-8"
            />
          </div>
          <Button
            type="button"
            size="sm"
            data-testid="sandbox-create-agent-btn"
            onClick={openCreate}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            新建 Agent
          </Button>
        </div>
      }
    >
      {/* Status Filter Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Agent 状态筛选"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-0.5"
        >
          {AGENT_STATUS_FILTERS.map((opt) => {
            const count =
              opt.value === 'all'
                ? agents.length
                : agents.filter((a) => resolveAgentStatus(a) === opt.value).length;
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(opt.value)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                )}
              >
                {opt.label}
                <span className="ml-1 tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {agentsQuery.isError && (
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      )}

      {agentsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title="暂无匹配的 Sandbox Agent"
          description="点击「新建 Agent」配置品牌头像、模型、Markdown Skills 和授权工具。"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((ag) => {
            const model = modelMap.get(ag.modelConfigId);
            const st = resolveAgentStatus(ag);
            const ver = ag.publishedVersion ?? ag.version ?? 1;
            return (
              <Card key={ag.id} data-testid={`sandbox-agent-card-${ag.id}`} className="flex flex-col">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-start justify-between gap-2 text-sm">
                    <div className="flex min-w-0 items-center gap-3">
                      <ResourceAvatar
                        avatar={ag.avatar}
                        name={ag.name}
                        fallbackIcon="sparkles"
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-[var(--foreground)]">
                            {ag.name}
                          </span>
                          <span className="font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                            v{ver}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                          {ag.category ? `${ag.category} · ` : ''}
                          {ag.id}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge status={st} />
                      {ag.hasUnpublishedChanges && (
                        <span className="text-[10px] font-medium text-[var(--warning)]">
                          有未发布变更
                        </span>
                      )}
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-2.5">
                    <p className="line-clamp-2 leading-relaxed text-[var(--muted-foreground)]">
                      {ag.summary || ag.description || '未填写能力描述'}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                      <span className="inline-flex items-center gap-1 font-mono text-[var(--foreground)]">
                        <Cpu className="h-3 w-3 text-[var(--primary)]" />
                        {model ? model.model : ag.modelConfigId}
                      </span>
                      <span>{ag.skillIds.length} Skills</span>
                      <span>{ag.allowedToolNames.length} Tools</span>
                      {ag.tags && ag.tags.length > 0 && (
                        <span className="truncate">{ag.tags.slice(0, 3).join(' · ')}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid={`sandbox-edit-agent-${ag.id}`}
                        className="h-7 gap-1 px-2 text-xs"
                        onClick={() => openEdit(ag)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        配置
                      </Button>
                      {st === 'published' ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          data-testid={`sandbox-disable-agent-${ag.id}`}
                          disabled={lifecycleBusy}
                          className="h-7 px-2 text-xs"
                          onClick={() => void handleLifecycle(ag, 'disable')}
                        >
                          停用
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={lifecycleBusy}
                          className="h-7 px-2 text-xs"
                          onClick={() => void handleLifecycle(ag, 'restore')}
                        >
                          恢复
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`删除 ${ag.name}`}
                        className="h-7 px-2 text-xs text-[var(--destructive)] hover:text-[var(--destructive)]"
                        onClick={() => setDeleteTarget(ag)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2.5 text-xs">
                      <Link
                        to={`/sandbox/playground?agentId=${encodeURIComponent(ag.id)}`}
                        data-testid={`sandbox-agent-playground-${ag.id}`}
                      >
                        <Play className="h-3 w-3" />
                        Playground 调试
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* 6-Tab Sandbox Agent Lifecycle Editor Drawer */}
      <FormDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        className="w-full max-w-2xl sm:max-w-2xl"
        title={editing ? `Agent 配置 · ${editing.name}` : '新建 Sandbox Agent'}
        subtitle={
          editing ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <StatusBadge status={resolveAgentStatus(editing)} />
              <span className="font-mono">
                v{editing.publishedVersion ?? editing.version ?? 1}
              </span>
              {editing.hasUnpublishedChanges && (
                <span className="font-medium text-[var(--warning)]">有未发布变更</span>
              )}
              <span>更新于 {formatFullTimestamp(editing.updatedAt)}</span>
            </div>
          ) : (
            '执行前自动捕获不可变配置与身份快照；历史记录不受后续编辑影响。'
          )
        }
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {editing ? '修改配置不会影响正在运行的任务与历史执行快照' : '保存后可随时在版本页发布'}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving || lifecycleBusy}
                onClick={() => setDrawerOpen(false)}
              >
                关闭
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="sandbox-save-agent-btn"
                disabled={saving || lifecycleBusy || !name.trim() || !modelConfigId || !systemPrompt.trim()}
                onClick={() => void handleSave()}
              >
                {saving ? '保存中...' : editing ? '保存草稿' : '创建草稿 Agent'}
              </Button>
            </div>
          </div>
        }
      >
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-[var(--muted)]/50 p-1">
            <TabsTrigger value="basic" data-testid="agent-tab-basic" className="px-2.5 text-xs">
              基础信息
            </TabsTrigger>
            <TabsTrigger value="model" data-testid="agent-tab-model" className="px-2.5 text-xs">
              模型配置
            </TabsTrigger>
            <TabsTrigger value="prompt" data-testid="agent-tab-prompt" className="px-2.5 text-xs">
              指令与 Skills
            </TabsTrigger>
            <TabsTrigger value="tools" data-testid="agent-tab-tools" className="px-2.5 text-xs">
              工具授权
            </TabsTrigger>
            <TabsTrigger value="playground" data-testid="agent-tab-playground" className="px-2.5 text-xs">
              Playground
            </TabsTrigger>
            <TabsTrigger value="versions" data-testid="agent-tab-versions" className="px-2.5 text-xs">
              版本与发布
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Basic Info & Avatar */}
          <TabsContent value="basic" className="space-y-4 text-xs">
            <AvatarPicker
              value={avatar}
              name={name || 'Agent'}
              fallbackIcon="sparkles"
              fallbackTone="blue"
              onChange={setAvatar}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="sb-agent-name" className="font-medium">
                  Agent 名称
                </label>
                <Input
                  id="sb-agent-name"
                  data-testid="sandbox-agent-name-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：风控专项核查 Agent"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="sb-agent-id" className="font-medium">
                  Agent ID（创建后锁定）
                </label>
                <Input
                  id="sb-agent-id"
                  data-testid="sandbox-agent-id-input"
                  value={agentId}
                  disabled={Boolean(editing)}
                  onChange={(e) => setAgentId(e.target.value)}
                  placeholder="留空自动生成，如 risk-audit-agent"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="sb-agent-category" className="font-medium">
                  业务分类
                </label>
                <Input
                  id="sb-agent-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="例如：数据计算 / 核验稽核 / 审批流程"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="sb-agent-tags" className="font-medium">
                  标签（逗号分隔）
                </label>
                <Input
                  id="sb-agent-tags"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="例如：出库核算, 差异率, 自动化"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sb-agent-summary" className="font-medium">
                一句话简介（展示于目录与选择器）
              </label>
              <Input
                id="sb-agent-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="简明说明该 Agent 的专业能力定位"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sb-agent-desc" className="font-medium">
                详细能力描述
              </label>
              <Textarea
                id="sb-agent-desc"
                data-testid="sandbox-agent-desc-input"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="说明该 Agent 擅长的业务领域、输入输出契约与协作边界"
              />
            </div>
          </TabsContent>

          {/* Tab 2: Model Config */}
          <TabsContent value="model" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <span className="font-medium">复用模型配置（ModelConfig）</span>
              <Select value={modelConfigId} onValueChange={setModelConfigId}>
                <SelectTrigger data-testid="sandbox-agent-model-select">
                  <SelectValue placeholder="选择模型配置" />
                </SelectTrigger>
                <SelectContent>
                  {models.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name} ({m.model})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedModel && (
              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--foreground)]">{selectedModel.name}</span>
                  <StatusBadge
                    status={selectedModel.apiKeyConfigured ? 'connected' : 'pending'}
                    label={selectedModel.apiKeyConfigured ? '密钥已配置' : '密钥未配置'}
                  />
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <dt className="text-[var(--muted-foreground)]">模型标识</dt>
                    <dd className="font-mono font-medium text-[var(--foreground)]">
                      {selectedModel.model}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted-foreground)]">Temperature</dt>
                    <dd className="font-mono font-medium text-[var(--foreground)]">
                      {selectedModel.temperature}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[var(--muted-foreground)]">Endpoint</dt>
                    <dd className="truncate font-mono text-[var(--foreground)]">
                      {selectedModel.baseUrl}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </TabsContent>

          {/* Tab 3: Prompt & Skills */}
          <TabsContent value="prompt" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="sb-agent-prompt" className="font-medium">
                系统提示词（System Prompt）
              </label>
              <Textarea
                id="sb-agent-prompt"
                data-testid="sandbox-agent-prompt-input"
                rows={6}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="定义该 Agent 的角色定位、边界约束与输出结构..."
              />
            </div>

            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 font-medium">
                <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
                绑定 Skills（运行期真实注入 Markdown 规则）
              </span>
              <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
                {skills.length === 0 ? (
                  <div className="text-[var(--muted-foreground)]">暂无可绑定 Skill</div>
                ) : (
                  skills.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 hover:bg-[var(--muted)]/40"
                    >
                      <Checkbox
                        data-testid={`sandbox-agent-skill-${s.id}`}
                        checked={skillIds.includes(s.id)}
                        onCheckedChange={() => toggleSkill(s.id)}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="font-medium text-[var(--foreground)]">{s.name}</span>
                        <span className="ml-1.5 text-[10px] text-[var(--muted-foreground)]">
                          {s.version}
                        </span>
                        {s.description && (
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            {s.description}
                          </div>
                        )}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </TabsContent>

          {/* Tab 4: Connectors & Tool Authorization */}
          <TabsContent value="tools" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 font-medium">
                <Plug className="h-3.5 w-3.5 text-[var(--primary)]" />
                绑定 Connectors
              </span>
              <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
                {connectors.map((c) => {
                  const disabled = c.status === 'reserved';
                  return (
                    <label
                      key={c.id}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded px-1.5 py-1',
                        disabled ? 'opacity-60' : 'cursor-pointer hover:bg-[var(--muted)]/40',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Checkbox
                          data-testid={`sandbox-agent-connector-${c.id}`}
                          checked={connectorIds.includes(c.id)}
                          disabled={disabled}
                          onCheckedChange={() => toggleConnector(c.id)}
                        />
                        <span className="font-medium">{c.name}</span>
                        <span className="font-mono text-[10px] text-[var(--muted-foreground)]">
                          ({c.tools.length} Tools)
                        </span>
                      </span>
                      {disabled && <Badge variant="warning">预留扩展</Badge>}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 font-medium">
                <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
                细粒度工具授权（仅限已选 Connector 提供的工具）
              </span>
              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
                {availableToolsForSelectedConnectors.length === 0 ? (
                  <div className="text-[var(--muted-foreground)]">
                    请先勾选上方 Connector 以发现可授权的业务工具。
                  </div>
                ) : (
                  availableToolsForSelectedConnectors.map((tool) => (
                    <label
                      key={tool.name}
                      className="flex cursor-pointer items-start justify-between gap-2 rounded px-1.5 py-1 hover:bg-[var(--muted)]/40"
                    >
                      <span className="flex items-start gap-2">
                        <Checkbox
                          data-testid={`sandbox-agent-tool-${tool.name}`}
                          checked={allowedToolNames.includes(tool.name)}
                          onCheckedChange={() => toggleTool(tool.name)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="font-mono font-medium text-[var(--foreground)]">
                            {tool.name}
                          </span>
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            {tool.description}
                          </div>
                        </span>
                      </span>
                      <Badge
                        variant={tool.sideEffectLevel !== 'read' ? 'warning' : 'success'}
                        className="shrink-0"
                      >
                        {tool.sideEffectLevel === 'approval'
                          ? '审批写'
                          : tool.sideEffectLevel === 'write'
                            ? '写操作'
                            : '只读'}
                      </Badge>
                    </label>
                  ))
                )}
              </div>
            </div>
          </TabsContent>

          {/* Tab 5: Playground Debugging & Quick Prompts */}
          <TabsContent value="playground" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="sb-agent-welcome" className="font-medium">
                调试欢迎语（可选）
              </label>
              <Textarea
                id="sb-agent-welcome"
                rows={2}
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                placeholder="在 Playground 空白会话中展示的引导语..."
              />
            </div>

            <div className="space-y-2">
              <span className="font-medium">推荐调试问题（可选）</span>
              <div className="flex items-center gap-2">
                <Input
                  value={newPromptText}
                  onChange={(e) => setNewPromptText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSuggestedPrompt();
                    }
                  }}
                  placeholder="输入常用调试提示词，按回车添加..."
                />
                <Button type="button" variant="outline" size="sm" onClick={addSuggestedPrompt}>
                  添加
                </Button>
              </div>
              {suggestedPrompts.length > 0 && (
                <div className="space-y-1.5">
                  {suggestedPrompts.map((p, idx) => (
                    <div
                      key={`${p}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5"
                    >
                      <span className="min-w-0 flex-1 break-words">{p}</span>
                      <button
                        type="button"
                        aria-label="删除调试问题"
                        onClick={() =>
                          setSuggestedPrompts((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {editing && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                <div className="space-y-0.5">
                  <div className="font-medium text-[var(--foreground)]">
                    立即在单 Agent Playground 验证效果
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    支持查看实时工具调用轨迹、已加载 Markdown Skills 与不可变配置快照。
                  </p>
                </div>
                <Button asChild size="sm" variant="outline" className="shrink-0 gap-1.5">
                  <Link to={`/sandbox/playground?agentId=${encodeURIComponent(editing.id)}`}>
                    <Play className="h-3.5 w-3.5" />
                    打开 Playground
                  </Link>
                </Button>
              </div>
            )}
          </TabsContent>

          {/* Tab 6: Versions & Lifecycle */}
          <TabsContent value="versions" className="space-y-4 text-xs">
            {!editing ? (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-4 text-center text-[var(--muted-foreground)]">
                请先点击「创建草稿 Agent」，保存后即可在此发布正式版本并暴露给 Studio 编排引用。
              </div>
            ) : (
              <>
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-medium text-[var(--foreground)]">发布新版本</div>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        发布后冻结版本快照并向 Studio 开放调用；历史执行记录始终保留执行当下的头像与版本信息。
                      </p>
                    </div>
                    <StatusBadge status={resolveAgentStatus(editing)} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={publishNote}
                      onChange={(e) => setPublishNote(e.target.value)}
                      placeholder="版本说明（可选），例如：升级核验规则与工具授权"
                    />
                    <Button
                      type="button"
                      size="sm"
                      data-testid="publish-agent-btn"
                      disabled={lifecycleBusy || saving}
                      onClick={() => void handlePublishAgent()}
                      className="shrink-0 gap-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      发布版本
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--border)] p-3.5">
                  <div className="font-medium text-[var(--foreground)]">生命周期与引用保护</div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    停用、归档或删除前服务端会自动检查 Studio 应用与工作流引用；若仍被引用将返回 409 冲突保护，历史记录不受影响。
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {resolveAgentStatus(editing) === 'published' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="drawer-disable-agent-btn"
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycle(editing, 'disable')}
                        className="gap-1.5"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        停用 Agent
                      </Button>
                    )}
                    {(resolveAgentStatus(editing) === 'disabled' ||
                      resolveAgentStatus(editing) === 'archived') && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycle(editing, 'restore')}
                        className="gap-1.5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        恢复启用
                      </Button>
                    )}
                    {resolveAgentStatus(editing) !== 'archived' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycle(editing, 'archive')}
                        className="gap-1.5"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        归档
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={lifecycleBusy}
                      onClick={() => setDeleteTarget(editing)}
                      className="gap-1.5 text-[var(--destructive)] hover:text-[var(--destructive)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除 Agent
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                    <History className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>历史版本记录（{(editing.versions ?? []).length}）</span>
                  </div>
                  {(editing.versions ?? []).length === 0 ? (
                    <p className="text-[11px] text-[var(--muted-foreground)]">暂无已发布版本。</p>
                  ) : (
                    <div className="space-y-1.5">
                      {[...(editing.versions ?? [])].reverse().map((v) => (
                        <div
                          key={v.version}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-[var(--foreground)]">
                                v{v.version}
                              </span>
                              {editing.publishedVersion === v.version && (
                                <span className="text-[10px] font-medium text-[var(--success)]">
                                  当前生效版本
                                </span>
                              )}
                            </div>
                            {v.note && (
                              <div className="text-[11px] text-[var(--muted-foreground)]">
                                {v.note}
                              </div>
                            )}
                          </div>
                          <div className="shrink-0 text-right text-[11px] text-[var(--muted-foreground)]">
                            <div>{v.publishedBy}</div>
                            <div>{formatFullTimestamp(v.publishedAt)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>
      </FormDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="删除 Sandbox Agent"
        description={
          deleteTarget
            ? `确定删除 Agent「${deleteTarget.name}」吗？若仍有 Studio 应用或工作流节点引用该 Agent，服务端将返回 409 阻止删除。`
            : ''
        }
        confirmLabel="确认删除"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </ContentLayout>
  );
}
