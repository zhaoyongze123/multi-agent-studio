import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Archive,
  CheckCircle2,
  ExternalLink,
  History,
  PauseCircle,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type {
  ApplicationDto,
  ApplicationStatus,
  ApplicationVisibility,
  ResourceAvatarDto,
  UserRole,
  WorkflowToolConfig,
} from '@studio/contracts';
import { AgentPicker } from '@/components/composite/AgentPicker';
import { AvatarPicker } from '@/components/composite/AvatarPicker';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { DataTable } from '@/components/composite/DataTable';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';
import type { ExternalActionContractPreviewDto } from '@/lib/api';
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
import { formatFullTimestamp } from '@/lib/format-time';
import { cn } from '@/lib/utils';

type StatusFilter = 'all' | ApplicationStatus;

const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'published', label: '已发布' },
  { value: 'draft', label: '草稿' },
  { value: 'disabled', label: '已停用' },
  { value: 'archived', label: '已归档' },
];

const ROLE_OPTIONS: Array<{ role: UserRole; label: string }> = [
  { role: 'end_user', label: '业务用户 (end_user)' },
  { role: 'operator', label: '运维操作员 (operator)' },
  { role: 'designer', label: '流程设计师 (designer)' },
  { role: 'admin', label: '平台管理员 (admin)' },
];

function parseTagsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、]/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  );
}

export function ApplicationsPage() {
  const queryClient = useQueryClient();
  const appsQuery = useQuery({
    queryKey: ['applications'],
    queryFn: () => studioApi.listApplications(),
  });
  const workflowsQuery = useQuery({
    queryKey: ['workflows', 'summary'],
    queryFn: () => studioApi.listWorkflows({ summary: true }),
  });
  const agentsQuery = useQuery({
    queryKey: ['agents'],
    queryFn: () => studioApi.listAgents(),
  });

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  const [editingApp, setEditingApp] = useState<ApplicationDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApplicationDto | null>(null);

  // Editable form state
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [avatar, setAvatar] = useState<ResourceAvatarDto | null>(null);
  const [category, setCategory] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [workflowId, setWorkflowId] = useState('');
  const [boundWorkflowIds, setBoundWorkflowIds] = useState<string[]>([]);
  const [workflowToolConfigs, setWorkflowToolConfigs] = useState<
    Record<string, WorkflowToolConfig>
  >({});
  const [expandedToolWfId, setExpandedToolWfId] = useState<string | null>(null);
  const [mainAgentId, setMainAgentId] = useState<string>('');
  const [mainAgentPrompt, setMainAgentPrompt] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [suggestedPrompts, setSuggestedPrompts] = useState<string[]>([]);
  const [newPromptText, setNewPromptText] = useState('');
  const [visibility, setVisibility] = useState<ApplicationVisibility>('all');
  const [allowedRoles, setAllowedRoles] = useState<UserRole[]>(['end_user', 'operator', 'designer', 'admin']);
  const [publishNote, setPublishNote] = useState('');

  const { capabilities } = useProviderCapabilities();
  const [saving, setSaving] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionContractBusy, setActionContractBusy] = useState(false);
  const [actionContractPreview, setActionContractPreview] =
    useState<ExternalActionContractPreviewDto | null>(null);

  const workflows = workflowsQuery.data?.workflows ?? [];
  const agents = agentsQuery.data?.agents ?? [];
  const allApplications = appsQuery.data?.applications ?? [];

  const filteredApplications = useMemo(
    () =>
      statusFilter === 'all'
        ? allApplications
        : allApplications.filter((a) => a.status === statusFilter),
    [allApplications, statusFilter],
  );

  const workflowNameMap = useMemo(
    () => new Map(workflows.map((w) => [w.id, w.name])),
    [workflows],
  );
  const workflowMap = useMemo(() => new Map(workflows.map((w) => [w.id, w])), [workflows]);
  const agentMap = useMemo(() => new Map(agents.map((a) => [a.agentId, a])), [agents]);

  // 引用状态检查：主 Agent 与绑定工作流是否仍在目录中且可发布运行
  const referenceIssues = useMemo(() => {
    const issues: string[] = [];
    if (mainAgentId && agentsQuery.data && !agentMap.has(mainAgentId)) {
      issues.push(`主 Agent「${mainAgentId}」未在当前 Agent 目录中发现或已停用`);
    }
    if (workflowsQuery.data) {
      const boundIds = Array.from(new Set([workflowId, ...boundWorkflowIds].filter(Boolean)));
      for (const wfId of boundIds) {
        const wf = workflowMap.get(wfId);
        if (!wf) {
          issues.push(`绑定的工作流「${wfId}」不存在或已被删除`);
        } else if (wf.status === 'archived') {
          issues.push(`绑定的工作流「${wf.name}」已归档，无法被正式运行调用`);
        } else if (!wf.publishedVersionId) {
          issues.push(`绑定的工作流「${wf.name}」尚未发布版本，应用发布前需先发布工作流`);
        }
      }
    }
    return issues;
  }, [
    mainAgentId,
    workflowId,
    boundWorkflowIds,
    agentMap,
    agentsQuery.data,
    workflowMap,
    workflowsQuery.data,
  ]);

  function openCreateDrawer() {
    const defaultWfId = workflows[0]?.id ?? '';
    setEditingApp(null);
    setActiveTab('basic');
    setName('');
    setSummary('');
    setDescription('');
    setAvatar({ kind: 'preset', presetIcon: 'layers', colorTone: 'indigo' });
    setCategory('业务协作');
    setTagsText('');
    setWorkflowId(defaultWfId);
    setBoundWorkflowIds(defaultWfId ? [defaultWfId] : []);
    setWorkflowToolConfigs({});
    setExpandedToolWfId(null);
    setMainAgentId('');
    setMainAgentPrompt('');
    setWelcomeMessage('');
    setSuggestedPrompts([]);
    setNewPromptText('');
    setVisibility('all');
    setAllowedRoles(['end_user', 'operator', 'designer', 'admin']);
    setPublishNote('');
    setActionContractPreview(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(app: ApplicationDto, initialTab = 'basic') {
    setEditingApp(app);
    setActiveTab(initialTab);
    setName(app.name);
    setSummary(app.summary ?? '');
    setDescription(app.description);
    setAvatar(app.avatar ?? null);
    setCategory(app.category ?? '');
    setTagsText((app.tags ?? []).join(', '));
    setWorkflowId(app.workflowId);
    setBoundWorkflowIds(app.boundWorkflowIds?.length ? app.boundWorkflowIds : [app.workflowId]);
    setWorkflowToolConfigs(app.workflowToolConfigs ?? {});
    setExpandedToolWfId(null);
    setMainAgentId(app.mainAgentId ?? '');
    setMainAgentPrompt(app.mainAgentPrompt ?? '');
    setWelcomeMessage(app.welcomeMessage ?? '');
    setSuggestedPrompts([...(app.suggestedPrompts ?? [])]);
    setNewPromptText('');
    setVisibility(app.visibility ?? 'all');
    setAllowedRoles(
      app.allowedRoles?.length
        ? (app.allowedRoles as UserRole[])
        : ['end_user', 'operator', 'designer', 'admin'],
    );
    setPublishNote('');
    setActionContractPreview(null);
    setDrawerOpen(true);
  }

  async function handlePreviewExternalActions() {
    if (!editingApp) return;
    setActionContractBusy(true);
    try {
      const preview = await studioApi.previewExternalActionContract(editingApp.id);
      setActionContractPreview(preview);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '外部动作契约预览失败');
    } finally {
      setActionContractBusy(false);
    }
  }

  async function handlePublishExternalActions() {
    if (!editingApp) return;
    setActionContractBusy(true);
    try {
      const published = await studioApi.publishExternalActionContract(editingApp.id);
      setActionContractPreview(published);
      toast.success(`已同步发布 ${published.actionCount} 个外部动作契约（revision: ${published.revision}）`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '外部动作契约发布失败');
    } finally {
      setActionContractBusy(false);
    }
  }

  function toggleCapabilityWorkflow(wfId: string) {
    if (wfId === workflowId) return;
    setBoundWorkflowIds((prev) =>
      prev.includes(wfId) ? prev.filter((id) => id !== wfId) : [...prev, wfId],
    );
  }

  function toggleAllowedRole(role: UserRole) {
    setAllowedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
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

  async function refreshApplications(updated?: ApplicationDto) {
    await queryClient.invalidateQueries({ queryKey: ['applications'] });
    if (updated) {
      setEditingApp(updated);
    }
  }

  async function handleSaveDraft() {
    if (!name.trim() || !workflowId) {
      toast.error('请填写应用名称并选择主工作流');
      return;
    }
    const normalizedBound = Array.from(new Set([workflowId, ...boundWorkflowIds]));
    const payload = {
      name: name.trim(),
      summary: summary.trim(),
      description: description.trim(),
      avatar,
      category: category.trim(),
      tags: parseTagsInput(tagsText),
      workflowId,
      boundWorkflowIds: normalizedBound,
      workflowToolConfigs,
      mainAgentId: mainAgentId || null,
      mainAgentPrompt: mainAgentPrompt.trim() || null,
      welcomeMessage: welcomeMessage.trim(),
      suggestedPrompts,
      visibility,
      allowedRoles,
    };

    setSaving(true);
    try {
      if (editingApp) {
        const updated = await studioApi.updateApplication(editingApp.id, payload);
        toast.success(
          updated.status === 'published'
            ? '草稿配置已保存（不影响线上已发布版本，发布新版本后生效）'
            : '应用配置已保存',
        );
        await refreshApplications(updated);
      } else {
        const created = await studioApi.createApplication({
          ...payload,
          status: 'draft',
        });
        toast.success(`已创建草稿应用「${created.name}」，可继续调试或在「版本与发布管理」中发布`);
        await refreshApplications(created);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishApp() {
    if (!editingApp) return;
    setLifecycleBusy(true);
    try {
      // 先保存当前未落盘草稿修改，再发布新版本
      const normalizedBound = Array.from(new Set([workflowId, ...boundWorkflowIds]));
      await studioApi.updateApplication(editingApp.id, {
        name: name.trim(),
        summary: summary.trim(),
        description: description.trim(),
        avatar,
        category: category.trim(),
        tags: parseTagsInput(tagsText),
        workflowId,
        boundWorkflowIds: normalizedBound,
        workflowToolConfigs,
        mainAgentId: mainAgentId || null,
        mainAgentPrompt: mainAgentPrompt.trim() || null,
        welcomeMessage: welcomeMessage.trim(),
        suggestedPrompts,
        visibility,
        allowedRoles,
      });
      const published = await studioApi.publishApplication(
        editingApp.id,
        publishNote.trim() || undefined,
      );
      setPublishNote('');
      toast.success(`已发布 v${published.publishedAppVersion ?? published.currentVersion} 正式版本`);
      await refreshApplications(published);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发布失败');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleLifecycleAction(action: 'disable' | 'archive' | 'restore') {
    if (!editingApp) return;
    setLifecycleBusy(true);
    try {
      const updated =
        action === 'disable'
          ? await studioApi.disableApplication(editingApp.id)
          : action === 'archive'
            ? await studioApi.archiveApplication(editingApp.id)
            : await studioApi.restoreApplication(editingApp.id);
      const label = action === 'disable' ? '已停用应用' : action === 'archive' ? '已归档应用' : '已恢复应用';
      toast.success(label);
      await refreshApplications(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleDeleteApp() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await studioApi.deleteApplication(deleteTarget.id);
      toast.success(`已删除应用「${deleteTarget.name}」`);
      if (editingApp?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setEditingApp(null);
      }
      setDeleteTarget(null);
      await refreshApplications();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（请确认应用未发布且无历史对话）');
    } finally {
      setDeleting(false);
    }
  }

  const columns = useMemo<Array<ColumnDef<ApplicationDto>>>(
    () => [
      {
        accessorKey: 'name',
        header: '应用',
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="flex min-w-0 items-center gap-3">
              <ResourceAvatar
                avatar={app.avatar}
                name={app.name}
                fallbackIcon="layers"
                size="md"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-[var(--foreground)]">{app.name}</span>
                  {app.category && (
                    <span className="hidden shrink-0 text-[11px] text-[var(--muted-foreground)] sm:inline">
                      {app.category}
                    </span>
                  )}
                </div>
                <div className="truncate text-xs text-[var(--muted-foreground)]">
                  {app.summary || app.description || '-'}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'mainAgentId',
        header: '主 Agent',
        cell: ({ row }) => {
          const id = row.original.mainAgentId;
          const ag = id ? agentMap.get(id) : undefined;
          return id ? (
            <div className="flex items-center gap-2 text-xs">
              <ResourceAvatar
                avatar={ag?.avatar}
                name={ag?.name ?? id}
                fallbackIcon="sparkles"
                size="xs"
              />
              <span className="truncate font-medium text-[var(--foreground)]">
                {ag?.name ?? id}
              </span>
              {!ag && agentsQuery.data && (
                <span className="shrink-0 text-[10px] text-[var(--destructive)]">引用失效</span>
              )}
            </div>
          ) : (
            <span className="text-xs text-[var(--muted-foreground)]">默认应用主对话</span>
          );
        },
      },
      {
        accessorKey: 'workflowId',
        header: '工作流能力',
        cell: ({ row }) => {
          const ids = Array.from(
            new Set([row.original.workflowId, ...(row.original.boundWorkflowIds ?? [])]),
          );
          const primaryName =
            workflowNameMap.get(row.original.workflowId) ?? row.original.workflowId;
          const extraCount = Math.max(0, ids.length - 1);
          return (
            <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <span className="truncate">{primaryName}</span>
              {extraCount > 0 && (
                <span className="shrink-0 font-mono text-[11px] text-[var(--foreground)]">
                  +{extraCount}
                </span>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'status',
        header: '生命周期与版本',
        cell: ({ row }) => {
          const app = row.original;
          const ver = app.publishedAppVersion ?? app.currentVersion ?? 1;
          return (
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={app.status} />
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">v{ver}</span>
              {app.hasUnpublishedChanges && (
                <span className="text-[11px] font-medium text-[var(--warning)]">有未发布草稿</span>
              )}
            </div>
          );
        },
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
              data-testid={`edit-app-${row.original.id}`}
              onClick={() => openEditDrawer(row.original)}
              className="h-7 gap-1 px-2 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" />
              配置
            </Button>
            <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
              <Link to={`/apps/${row.original.id}/chat`}>
                试聊 / 打开
                <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
              <Link to="/executions">运行记录</Link>
            </Button>
          </div>
        ),
      },
    ],
    [agentMap, workflowNameMap, agentsQuery.data],
  );

  return (
    <ContentLayout
      title="应用管理"
      actions={
        <Button
          type="button"
          size="sm"
          data-testid="create-app-btn"
          onClick={openCreateDrawer}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          新建应用
        </Button>
      }
    >
      {/* Lifecycle Status Filter Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="应用状态筛选"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-0.5"
        >
          {STATUS_FILTER_OPTIONS.map((opt) => {
            const count =
              opt.value === 'all'
                ? allApplications.length
                : allApplications.filter((a) => a.status === opt.value).length;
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

      <DataTable
        columns={columns}
        data={filteredApplications}
        searchable
        searchPlaceholder="搜索应用名称、简介或分类..."
        emptyTitle="暂无匹配的应用"
        emptyDescription="点击右上角「新建应用」创建草稿并配置主 Agent、工作流能力与对话体验。"
      />

      {/* 6-Tab Resource Lifecycle Configuration Drawer */}
      <FormDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        className="w-full max-w-2xl sm:max-w-2xl"
        title={editingApp ? `应用配置 · ${editingApp.name}` : '新建应用'}
        subtitle={
          editingApp ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <StatusBadge status={editingApp.status} />
              <span className="font-mono">
                v{editingApp.publishedAppVersion ?? editingApp.currentVersion ?? 1}
              </span>
              {editingApp.hasUnpublishedChanges && (
                <span className="font-medium text-[var(--warning)]">存在未发布草稿修改</span>
              )}
              <span>更新于 {formatFullTimestamp(editingApp.updatedAt)}</span>
            </div>
          ) : (
            '新应用默认以草稿态创建，完成配置与调试后可发布正式版本。'
          )
        }
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {editingApp?.status === 'published'
                ? '保存草稿不会影响正在使用的线上版本'
                : '修改将直接保存至当前草稿'}
            </div>
            <div className="flex items-center gap-2">
              {editingApp && (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/apps/${editingApp.id}/chat`} data-testid="app-test-chat-btn">
                      试聊联调
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/executions" data-testid="app-runs-link">
                      运行记录
                    </Link>
                  </Button>
                </>
              )}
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
                data-testid="save-app-btn"
                disabled={saving || lifecycleBusy || !name.trim() || !workflowId}
                onClick={() => void handleSaveDraft()}
              >
                {saving ? '保存中...' : editingApp ? '保存草稿' : '创建草稿应用'}
              </Button>
            </div>
          </div>
        }
      >
        {referenceIssues.length > 0 && (
          <div
            data-testid="app-reference-status"
            className="mb-3 space-y-1 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-[11px] text-[var(--warning)]"
          >
            <div className="font-medium">引用状态检查（{referenceIssues.length} 项需处理）</div>
            {referenceIssues.map((issue) => (
              <div key={issue}>· {issue}</div>
            ))}
          </div>
        )}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-[var(--muted)]/50 p-1">
            <TabsTrigger value="basic" data-testid="app-tab-basic" className="text-xs">
              基础信息
            </TabsTrigger>
            <TabsTrigger value="agent" data-testid="app-tab-agent" className="text-xs">
              主 Agent
            </TabsTrigger>
            <TabsTrigger value="workflows" data-testid="app-tab-workflows" className="text-xs">
              工作流能力
            </TabsTrigger>
            <TabsTrigger value="experience" data-testid="app-tab-experience" className="text-xs">
              对话体验
            </TabsTrigger>
            <TabsTrigger value="permissions" data-testid="app-tab-permissions" className="text-xs">
              权限与可见范围
            </TabsTrigger>
            <TabsTrigger value="versions" data-testid="app-tab-versions" className="text-xs">
              版本与发布管理
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Basic Info */}
          <TabsContent value="basic" className="space-y-4 text-xs">
            <AvatarPicker
              value={avatar}
              name={name || '应用'}
              fallbackIcon="layers"
              fallbackTone="indigo"
              onChange={setAvatar}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="app-name" className="font-medium text-[var(--foreground)]">
                  应用名称
                </label>
                <Input
                  id="app-name"
                  data-testid="app-name-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：合同审核与风险提示助手"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="app-category" className="font-medium text-[var(--foreground)]">
                  业务分类
                </label>
                <Input
                  id="app-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="例如：供应链财务 / 经营风控 / 研发协作"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="app-summary" className="font-medium text-[var(--foreground)]">
                一句话简介（展示于应用广场与对话标题栏）
              </label>
              <Input
                id="app-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="简明概括该应用面向业务用户提供的核心价值..."
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="app-desc" className="font-medium text-[var(--foreground)]">
                详细描述
              </label>
              <Textarea
                id="app-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="说明适用场景、输入要求、自动化协作流程及交付物..."
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="app-tags" className="font-medium text-[var(--foreground)]">
                标签（使用逗号分隔）
              </label>
              <Input
                id="app-tags"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="例如：合同审核, 自动审批, 返工复核"
              />
            </div>
          </TabsContent>

          {/* Tab 2: Main Agent */}
          <TabsContent value="agent" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <span className="font-medium text-[var(--foreground)]">
                主 Agent（从当前 Provider 只读发现）
              </span>
              <AgentPicker
                agents={agents}
                value={mainAgentId}
                onChange={setMainAgentId}
                allowDefault
                data-testid="app-main-agent-select"
              />
              {mainAgentId && agentsQuery.data && !agentMap.has(mainAgentId) && (
                <p
                  data-testid="app-main-agent-ref-warning"
                  className="text-[11px] text-[var(--destructive)]"
                >
                  当前主 Agent「{mainAgentId}」未在 Agent 目录中发现或已停用，请重新选择。
                </p>
              )}
              <p className="text-[11px] text-[var(--muted-foreground)]">
                主 Agent 负责理解用户意图、进行前置澄清并在合适时机调用已绑定的工作流能力。
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="app-main-agent-prompt"
                className="font-medium text-[var(--foreground)]"
              >
                应用级附加指令（叠加在主 Agent 基础提示词之后）
              </label>
              <Textarea
                id="app-main-agent-prompt"
                value={mainAgentPrompt}
                onChange={(e) => setMainAgentPrompt(e.target.value)}
                rows={5}
                placeholder="定义该应用的路由偏好、业务口径、输出风格或澄清规则..."
              />
            </div>
          </TabsContent>

          {/* Tab 3: Workflow Capabilities */}
          <TabsContent value="workflows" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <span className="font-medium text-[var(--foreground)]">默认主工作流</span>
              <Select
                value={workflowId}
                onValueChange={(nextId) => {
                  setWorkflowId(nextId);
                  setBoundWorkflowIds((prev) => Array.from(new Set([nextId, ...prev])));
                }}
              >
                <SelectTrigger data-testid="app-primary-workflow-select">
                  <SelectValue placeholder="选择主工作流" />
                </SelectTrigger>
                <SelectContent>
                  {workflows.map((wf) => (
                    <SelectItem key={wf.id} value={wf.id}>
                      {wf.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <span className="font-medium text-[var(--foreground)]">
                可编排工作流能力集合（多选）
              </span>
              <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3">
                {workflows.map((wf) => {
                  const isPrimary = wf.id === workflowId;
                  const checked = isPrimary || boundWorkflowIds.includes(wf.id);
                  const isToolExpanded = checked && expandedToolWfId === wf.id;
                  const toolCfg = workflowToolConfigs[wf.id] ?? {};
                  return (
                    <div key={wf.id} className="rounded border border-transparent bg-[var(--card)]/70 p-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label className="flex cursor-pointer items-center gap-2">
                          <Checkbox
                            checked={checked}
                            disabled={isPrimary}
                            onCheckedChange={() => toggleCapabilityWorkflow(wf.id)}
                          />
                          <span className="font-medium text-[var(--foreground)]">{wf.name}</span>
                          {!wf.publishedVersionId && (
                            <span className="text-[10px] text-[var(--warning)]">未发布</span>
                          )}
                          {wf.status === 'archived' && (
                            <span className="text-[10px] text-[var(--destructive)]">已归档</span>
                          )}
                        </label>
                        <div className="flex items-center gap-2">
                          {isPrimary && (
                            <span className="text-[10px] text-[var(--muted-foreground)]">主工作流</span>
                          )}
                          {checked && (
                            <button
                              type="button"
                              className="text-[11px] text-[var(--primary)] hover:underline"
                              onClick={() =>
                                setExpandedToolWfId(isToolExpanded ? null : wf.id)
                              }
                              data-testid={`app-tool-cfg-toggle-${wf.id}`}
                            >
                              {isToolExpanded ? '收起工具说明' : '工具别名/说明'}
                            </button>
                          )}
                        </div>
                      </div>
                      {isToolExpanded && (
                        <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2">
                          <Input
                            value={toolCfg.toolAlias ?? ''}
                            onChange={(e) =>
                              setWorkflowToolConfigs((prev) => ({
                                ...prev,
                                [wf.id]: { ...prev[wf.id], toolAlias: e.target.value },
                              }))
                            }
                            placeholder="工具别名（英文标识，如 start_contract_review）"
                            className="h-7 font-mono text-[11px]"
                            data-testid={`app-tool-alias-${wf.id}`}
                          />
                          <Input
                            value={toolCfg.toolDescription ?? ''}
                            onChange={(e) =>
                              setWorkflowToolConfigs((prev) => ({
                                ...prev,
                                [wf.id]: { ...prev[wf.id], toolDescription: e.target.value },
                              }))
                            }
                            placeholder="调用说明（供主 Agent 识别何时调用该工作流）"
                            className="h-7 text-[11px]"
                            data-testid={`app-tool-desc-${wf.id}`}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </TabsContent>

          {/* Tab 4: Chat Experience */}
          <TabsContent value="experience" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="app-welcome" className="font-medium text-[var(--foreground)]">
                对话欢迎语
              </label>
              <Textarea
                id="app-welcome"
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                rows={3}
                placeholder="用户新建对话时展示在欢迎界面的开场引导语..."
              />
            </div>

            <div className="space-y-2">
              <span className="font-medium text-[var(--foreground)]">
                推荐问题（用户点击即可一键发起任务）
              </span>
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
                  placeholder="输入一条推荐提问，按回车或点击添加..."
                />
                <Button type="button" variant="outline" size="sm" onClick={addSuggestedPrompt}>
                  添加
                </Button>
              </div>
              {suggestedPrompts.length === 0 ? (
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  暂未配置推荐问题，将使用默认引导建议。
                </p>
              ) : (
                <div className="space-y-1.5">
                  {suggestedPrompts.map((prompt, idx) => (
                    <div
                      key={`${prompt}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
                    >
                      <span className="min-w-0 flex-1 break-words text-xs text-[var(--foreground)]">
                        {prompt}
                      </span>
                      <button
                        type="button"
                        aria-label="删除推荐问题"
                        onClick={() =>
                          setSuggestedPrompts((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          {/* Tab 5: Permissions & Visibility */}
          <TabsContent value="permissions" className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <span className="font-medium text-[var(--foreground)]">用户端可见范围</span>
              <Select
                value={visibility}
                onValueChange={(v) => setVisibility(v as ApplicationVisibility)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部登录用户可见</SelectItem>
                  <SelectItem value="roles">仅指定角色可见</SelectItem>
                  <SelectItem value="owner">仅创建人与管理员可见</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {visibility === 'roles' && (
              <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3">
                <span className="font-medium text-[var(--foreground)]">允许访问的角色</span>
                <div className="space-y-1.5">
                  {ROLE_OPTIONS.map((item) => (
                    <label
                      key={item.role}
                      className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground)]"
                    >
                      <Checkbox
                        checked={allowedRoles.includes(item.role)}
                        onCheckedChange={() => toggleAllowedRole(item.role)}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {editingApp && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3 text-[11px] text-[var(--muted-foreground)]">
                <div>创建人：{editingApp.ownerId}</div>
                <div className="mt-1">创建时间：{formatFullTimestamp(editingApp.createdAt)}</div>
              </div>
            )}
          </TabsContent>

          {/* Tab 6: Versions & Lifecycle Management */}
          <TabsContent value="versions" className="space-y-4 text-xs">
            {!editingApp ? (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-4 text-center text-[var(--muted-foreground)]">
                请先点击底部「创建草稿应用」保存基础配置，随后可在此发布正式版本与管理生命周期。
              </div>
            ) : (
              <>
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-medium text-[var(--foreground)]">发布正式版本</div>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        发布后锁定不可变版本快照，后续新任务使用最新配置，运行中与历史任务保持原版本快照。
                      </p>
                    </div>
                    <StatusBadge status={editingApp.status} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={publishNote}
                      onChange={(e) => setPublishNote(e.target.value)}
                      placeholder="本次版本发布说明（可选），例如：补充推荐问题与品牌头像"
                    />
                    <Button
                      type="button"
                      size="sm"
                      data-testid="publish-app-btn"
                      disabled={lifecycleBusy || saving}
                      onClick={() => void handlePublishApp()}
                      className="shrink-0 gap-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {editingApp.publishedAppVersion ? '发布新版本' : '正式发布'}
                    </Button>
                  </div>
                </div>

                {/* External Action Contract */}
                <div className="space-y-2.5 rounded-xl border border-[var(--border)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-medium text-[var(--foreground)]">
                        外部动作契约（External Actions）
                      </div>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        将当前应用绑定的工作流与生命周期控制能力导出为标准动作契约，供主 Agent 网关发现与调用。
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="preview-external-actions-btn"
                      disabled={actionContractBusy}
                      onClick={() => void handlePreviewExternalActions()}
                    >
                      预览动作契约
                    </Button>
                    {capabilities.supportsActionPublish && (
                      <Button
                        type="button"
                        size="sm"
                        data-testid="publish-external-actions-btn"
                        disabled={actionContractBusy}
                        onClick={() => void handlePublishExternalActions()}
                      >
                        同步发布契约
                      </Button>
                    )}
                  </div>
                  {actionContractPreview && (
                    <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
                      <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                        <span>
                          格式：{actionContractPreview.targetFormat} · 动作数：
                          {actionContractPreview.actionCount}
                        </span>
                        <span>版本：v{actionContractPreview.version}</span>
                      </div>
                      <pre className="max-h-48 overflow-auto rounded bg-[var(--background)] p-2 font-mono text-[11px] text-[var(--foreground)]">
                        {JSON.stringify(actionContractPreview.contractDocument, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Lifecycle Operations */}
                <div className="space-y-2 rounded-xl border border-[var(--border)] p-3.5">
                  <div className="font-medium text-[var(--foreground)]">生命周期控制</div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    停用或归档后将禁止发起新对话或新消息，所有历史对话与执行记录完整保留、支持只读回放。
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {editingApp.status === 'published' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="disable-app-btn"
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycleAction('disable')}
                        className="gap-1.5"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        停用应用
                      </Button>
                    )}
                    {(editingApp.status === 'disabled' || editingApp.status === 'archived') && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="restore-app-btn"
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycleAction('restore')}
                        className="gap-1.5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        恢复启用
                      </Button>
                    )}
                    {editingApp.status !== 'archived' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="archive-app-btn"
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycleAction('archive')}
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
                      data-testid="delete-app-btn"
                      disabled={lifecycleBusy}
                      onClick={() => setDeleteTarget(editingApp)}
                      className="gap-1.5 text-[var(--destructive)] hover:text-[var(--destructive)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除应用
                    </Button>
                  </div>
                </div>

                {/* Version History */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                    <History className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>历史发布版本（{(editingApp.versions ?? []).length}）</span>
                  </div>
                  {(editingApp.versions ?? []).length === 0 ? (
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      尚未发布过正式版本。
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {[...(editingApp.versions ?? [])].reverse().map((v) => (
                        <div
                          key={v.version}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-[var(--foreground)]">
                                v{v.version}
                              </span>
                              {editingApp.publishedAppVersion === v.version && (
                                <span className="text-[10px] font-medium text-[var(--success)]">
                                  当前线上版本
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
        title="删除应用"
        description={
          deleteTarget
            ? `确定删除应用「${deleteTarget.name}」吗？若该应用已发布或存在历史对话记录，服务端将返回 409 阻止删除，请改为「停用」或「归档」。`
            : ''
        }
        confirmLabel="确认删除"
        loading={deleting}
        onConfirm={handleDeleteApp}
      />
    </ContentLayout>
  );
}
