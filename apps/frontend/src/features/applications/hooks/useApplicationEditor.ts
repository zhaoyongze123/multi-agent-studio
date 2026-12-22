import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ApplicationDto, UserRole, WorkflowToolConfig } from '@studio/contracts';
import type { AgentItem, ExternalActionContractPreviewDto, WorkflowRecord } from '@/lib/api';
import { buildApplicationPayload, toEditorModelFromApp } from '../adapters';
import {
  useAgentsQuery,
  useApplicationLifecycleMutation,
  useApplicationsQuery,
  useCreateApplicationMutation,
  useDeleteApplicationMutation,
  usePreviewExternalActionsMutation,
  usePublishApplicationMutation,
  usePublishExternalActionsMutation,
  useUpdateApplicationMutation,
  useWorkflowsSummaryQuery,
  type ApplicationLifecycleAction,
} from '../queries';
import {
  canSaveEditorModel,
  createEmptyEditorModel,
  type ApplicationEditorModel,
  type StatusFilter,
} from '../schema';

export interface ApplicationEditorController {
  applications: ApplicationDto[];
  filteredApplications: ApplicationDto[];
  workflows: WorkflowRecord[];
  agents: AgentItem[];
  agentsLoaded: boolean;
  workflowNameMap: Map<string, string>;
  workflowMap: Map<string, WorkflowRecord>;
  agentMap: Map<string, AgentItem>;
  statusFilter: StatusFilter;
  setStatusFilter: (filter: StatusFilter) => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  editingApp: ApplicationDto | null;
  deleteTarget: ApplicationDto | null;
  setDeleteTarget: (app: ApplicationDto | null) => void;
  model: ApplicationEditorModel;
  updateModel: (patch: Partial<ApplicationEditorModel>) => void;
  newPromptText: string;
  setNewPromptText: (text: string) => void;
  expandedToolWfId: string | null;
  setExpandedToolWfId: (wfId: string | null) => void;
  publishNote: string;
  setPublishNote: (note: string) => void;
  referenceIssues: string[];
  saving: boolean;
  lifecycleBusy: boolean;
  deleting: boolean;
  actionContractBusy: boolean;
  actionContractPreview: ExternalActionContractPreviewDto | null;
  openCreateDrawer: () => void;
  openEditDrawer: (app: ApplicationDto, initialTab?: string) => void;
  changePrimaryWorkflow: (nextId: string) => void;
  toggleCapabilityWorkflow: (wfId: string) => void;
  toggleAllowedRole: (role: UserRole) => void;
  addSuggestedPrompt: () => void;
  removeSuggestedPrompt: (index: number) => void;
  updateWorkflowToolConfig: (wfId: string, patch: Partial<WorkflowToolConfig>) => void;
  handleSaveDraft: () => Promise<void>;
  handlePublishApp: () => Promise<void>;
  handleLifecycleAction: (action: ApplicationLifecycleAction) => Promise<void>;
  handleDeleteApp: () => Promise<void>;
  handlePreviewExternalActions: () => Promise<void>;
  handlePublishExternalActions: () => Promise<void>;
}

/**
 * 应用管理页面的状态与生命周期中心：
 * 统一管理列表查询、抽屉/表单编辑模型、保存发布、生命周期与外部动作契约操作，
 * 页面与展示组件只消费本 hook 暴露的数据与动作。
 */
export function useApplicationEditor(): ApplicationEditorController {
  const appsQuery = useApplicationsQuery();
  const workflowsQuery = useWorkflowsSummaryQuery();
  const agentsQuery = useAgentsQuery();

  const createMutation = useCreateApplicationMutation();
  const updateMutation = useUpdateApplicationMutation();
  const publishMutation = usePublishApplicationMutation();
  const lifecycleMutation = useApplicationLifecycleMutation();
  const deleteMutation = useDeleteApplicationMutation();
  const previewExternalMutation = usePreviewExternalActionsMutation();
  const publishExternalMutation = usePublishExternalActionsMutation();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  const [editingApp, setEditingApp] = useState<ApplicationDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApplicationDto | null>(null);

  // 编辑器表单状态：所有 Tab 字段集中在同一模型，保存/发布前统一转换为请求体
  const [model, setModel] = useState<ApplicationEditorModel>(() => createEmptyEditorModel());
  const [expandedToolWfId, setExpandedToolWfId] = useState<string | null>(null);
  const [newPromptText, setNewPromptText] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [actionContractPreview, setActionContractPreview] =
    useState<ExternalActionContractPreviewDto | null>(null);

  const workflows = workflowsQuery.data?.workflows ?? [];
  const agents = agentsQuery.data?.agents ?? [];
  const allApplications = appsQuery.data?.applications ?? [];
  const workflowsLoaded = Boolean(workflowsQuery.data);
  const agentsLoaded = Boolean(agentsQuery.data);

  const filteredApplications = useMemo(
    () =>
      statusFilter === 'all'
        ? allApplications
        : allApplications.filter((a) => a.status === statusFilter),
    [allApplications, statusFilter],
  );

  const workflowNameMap = useMemo(() => new Map(workflows.map((w) => [w.id, w.name])), [workflows]);
  const workflowMap = useMemo(() => new Map(workflows.map((w) => [w.id, w])), [workflows]);
  const agentMap = useMemo(() => new Map(agents.map((a) => [a.agentId, a])), [agents]);

  // 引用状态检查：主 Agent 与绑定工作流是否仍在目录中且可发布运行
  const referenceIssues = useMemo(() => {
    const issues: string[] = [];
    if (model.mainAgentId && agentsLoaded && !agentMap.has(model.mainAgentId)) {
      issues.push(`主 Agent「${model.mainAgentId}」未在当前 Agent 目录中发现或已停用`);
    }
    if (workflowsLoaded) {
      const boundIds = Array.from(
        new Set([model.workflowId, ...model.boundWorkflowIds].filter(Boolean)),
      );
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
    model.mainAgentId,
    model.workflowId,
    model.boundWorkflowIds,
    agentMap,
    agentsLoaded,
    workflowMap,
    workflowsLoaded,
  ]);

  function updateModel(patch: Partial<ApplicationEditorModel>) {
    setModel((prev) => ({ ...prev, ...patch }));
  }

  function openCreateDrawer() {
    const defaultWfId = workflows[0]?.id ?? '';
    setEditingApp(null);
    setActiveTab('basic');
    setModel(createEmptyEditorModel(defaultWfId));
    setExpandedToolWfId(null);
    setNewPromptText('');
    setPublishNote('');
    setActionContractPreview(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(app: ApplicationDto, initialTab = 'basic') {
    setEditingApp(app);
    setActiveTab(initialTab);
    setModel(toEditorModelFromApp(app));
    setExpandedToolWfId(null);
    setNewPromptText('');
    setPublishNote('');
    setActionContractPreview(null);
    setDrawerOpen(true);
  }

  function changePrimaryWorkflow(nextId: string) {
    setModel((prev) => ({
      ...prev,
      workflowId: nextId,
      boundWorkflowIds: Array.from(new Set([nextId, ...prev.boundWorkflowIds])),
    }));
  }

  function toggleCapabilityWorkflow(wfId: string) {
    if (wfId === model.workflowId) return;
    setModel((prev) => ({
      ...prev,
      boundWorkflowIds: prev.boundWorkflowIds.includes(wfId)
        ? prev.boundWorkflowIds.filter((id) => id !== wfId)
        : [...prev.boundWorkflowIds, wfId],
    }));
  }

  function toggleAllowedRole(role: UserRole) {
    setModel((prev) => ({
      ...prev,
      allowedRoles: prev.allowedRoles.includes(role)
        ? prev.allowedRoles.filter((r) => r !== role)
        : [...prev.allowedRoles, role],
    }));
  }

  function addSuggestedPrompt() {
    const trimmed = newPromptText.trim();
    if (!trimmed) return;
    setModel((prev) => ({
      ...prev,
      suggestedPrompts: prev.suggestedPrompts.includes(trimmed)
        ? prev.suggestedPrompts
        : [...prev.suggestedPrompts, trimmed],
    }));
    setNewPromptText('');
  }

  function removeSuggestedPrompt(index: number) {
    setModel((prev) => ({
      ...prev,
      suggestedPrompts: prev.suggestedPrompts.filter((_, i) => i !== index),
    }));
  }

  function updateWorkflowToolConfig(wfId: string, patch: Partial<WorkflowToolConfig>) {
    setModel((prev) => ({
      ...prev,
      workflowToolConfigs: {
        ...prev.workflowToolConfigs,
        [wfId]: { ...prev.workflowToolConfigs[wfId], ...patch },
      },
    }));
  }

  async function handlePreviewExternalActions() {
    if (!editingApp) return;
    try {
      const preview = await previewExternalMutation.mutateAsync(editingApp.id);
      setActionContractPreview(preview);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '外部动作契约预览失败');
    }
  }

  async function handlePublishExternalActions() {
    if (!editingApp) return;
    try {
      const published = await publishExternalMutation.mutateAsync(editingApp.id);
      setActionContractPreview(published);
      toast.success(
        `已同步发布 ${published.actionCount} 个外部动作契约（revision: ${published.revision}）`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '外部动作契约发布失败');
    }
  }

  async function handleSaveDraft() {
    if (!canSaveEditorModel(model)) {
      toast.error('请填写应用名称并选择主工作流');
      return;
    }
    const payload = buildApplicationPayload(model);
    try {
      if (editingApp) {
        const updated = await updateMutation.mutateAsync({ id: editingApp.id, payload });
        toast.success(
          updated.status === 'published'
            ? '草稿配置已保存（不影响线上已发布版本，发布新版本后生效）'
            : '应用配置已保存',
        );
        setEditingApp(updated);
      } else {
        const created = await createMutation.mutateAsync(payload);
        toast.success(`已创建草稿应用「${created.name}」，可继续调试或在「版本与发布管理」中发布`);
        setEditingApp(created);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    }
  }

  async function handlePublishApp() {
    if (!editingApp) return;
    try {
      const published = await publishMutation.mutateAsync({
        id: editingApp.id,
        payload: buildApplicationPayload(model),
        note: publishNote.trim() || undefined,
      });
      setPublishNote('');
      toast.success(
        `已发布 v${published.publishedAppVersion ?? published.currentVersion} 正式版本`,
      );
      setEditingApp(published);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发布失败');
    }
  }

  async function handleLifecycleAction(action: ApplicationLifecycleAction) {
    if (!editingApp) return;
    try {
      const updated = await lifecycleMutation.mutateAsync({ id: editingApp.id, action });
      const label =
        action === 'disable' ? '已停用应用' : action === 'archive' ? '已归档应用' : '已恢复应用';
      toast.success(label);
      setEditingApp(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '状态切换失败');
    }
  }

  async function handleDeleteApp() {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success(`已删除应用「${deleteTarget.name}」`);
      if (editingApp?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setEditingApp(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（请确认应用未发布且无历史对话）');
    }
  }

  return {
    applications: allApplications,
    filteredApplications,
    workflows,
    agents,
    agentsLoaded,
    workflowNameMap,
    workflowMap,
    agentMap,
    statusFilter,
    setStatusFilter,
    drawerOpen,
    setDrawerOpen,
    activeTab,
    setActiveTab,
    editingApp,
    deleteTarget,
    setDeleteTarget,
    model,
    updateModel,
    newPromptText,
    setNewPromptText,
    expandedToolWfId,
    setExpandedToolWfId,
    publishNote,
    setPublishNote,
    referenceIssues,
    saving: createMutation.isPending || updateMutation.isPending,
    lifecycleBusy: publishMutation.isPending || lifecycleMutation.isPending,
    deleting: deleteMutation.isPending,
    actionContractBusy: previewExternalMutation.isPending || publishExternalMutation.isPending,
    actionContractPreview,
    openCreateDrawer,
    openEditDrawer,
    changePrimaryWorkflow,
    toggleCapabilityWorkflow,
    toggleAllowedRole,
    addSuggestedPrompt,
    removeSuggestedPrompt,
    updateWorkflowToolConfig,
    handleSaveDraft,
    handlePublishApp,
    handleLifecycleAction,
    handleDeleteApp,
    handlePreviewExternalActions,
    handlePublishExternalActions,
  };
}
