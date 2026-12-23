import { useState } from 'react';
import { toast } from 'sonner';
import type { ModelDefinitionDto } from '@studio/contracts';
import type { SandboxAgentConfigDto } from '../../api';
import {
  resolveAgentStatus,
  toCreateAgentPayload,
  toPublishAgentPayload,
  toUpdateAgentPayload,
} from '../adapters';
import {
  useAgentLifecycleMutation,
  useCreateSandboxAgentMutation,
  useDeleteSandboxAgentMutation,
  useInvalidateSandboxAgents,
  usePublishSandboxAgentMutation,
  useUpdateSandboxAgentMutation,
  type AgentLifecycleAction,
} from '../queries';
import { AGENT_FORM_REQUIRED_MESSAGE, isAgentFormReady } from '../schema';
import type { AgentFormController } from './useAgentForm';

interface UseAgentActionsParams {
  models: ModelDefinitionDto[];
  editing: SandboxAgentConfigDto | null;
  setEditing: (agent: SandboxAgentConfigDto | null) => void;
  form: AgentFormController;
  setDrawerOpen: (open: boolean) => void;
  setActiveTab: (tab: string) => void;
  deleteTarget: SandboxAgentConfigDto | null;
  setDeleteTarget: (agent: SandboxAgentConfigDto | null) => void;
}

/**
 * Agent 页面业务操作：新建/编辑抽屉开关、保存、发布、生命周期切换与删除。
 * 所有 toast 文案与错误回退文案与原页面保持一致。
 */
export function useAgentActions({
  models,
  editing,
  setEditing,
  form,
  setDrawerOpen,
  setActiveTab,
  deleteTarget,
  setDeleteTarget,
}: UseAgentActionsParams) {
  const [saving, setSaving] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const invalidateAgents = useInvalidateSandboxAgents();
  const createMutation = useCreateSandboxAgentMutation();
  const updateMutation = useUpdateSandboxAgentMutation();
  const publishMutation = usePublishSandboxAgentMutation();
  const lifecycleMutation = useAgentLifecycleMutation();
  const deleteMutation = useDeleteSandboxAgentMutation();

  async function refreshAgents(updated?: SandboxAgentConfigDto) {
    await invalidateAgents();
    if (updated) setEditing(updated);
  }

  function openCreate() {
    const defaultModel = models[0]?.id ?? '';
    setEditing(null);
    setActiveTab('basic');
    form.resetForCreate(defaultModel);
    setDrawerOpen(true);
  }

  function openEdit(agent: SandboxAgentConfigDto, initialTab = 'basic') {
    setEditing(agent);
    setActiveTab(initialTab);
    form.resetForEdit(agent);
    setDrawerOpen(true);
  }

  async function handleSave() {
    const { values } = form;
    if (!isAgentFormReady(values)) {
      toast.error(AGENT_FORM_REQUIRED_MESSAGE);
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const res = await updateMutation.mutateAsync({
          id: editing.id,
          payload: toUpdateAgentPayload(values, editing),
        });
        toast.success(
          resolveAgentStatus(res.agent) === 'published'
            ? `已保存「${res.agent.name}」草稿修改（发布新版本后锁定版本快照）`
            : `已更新 Agent「${res.agent.name}」`,
        );
        await refreshAgents(res.agent);
      } else {
        const res = await createMutation.mutateAsync(toCreateAgentPayload(values));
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
    const { values } = form;
    setLifecycleBusy(true);
    try {
      await updateMutation.mutateAsync({
        id: editing.id,
        payload: toPublishAgentPayload(values),
      });
      const res = await publishMutation.mutateAsync({
        id: editing.id,
        note: values.publishNote.trim() || undefined,
      });
      form.setField('publishNote', '');
      toast.success(`已发布 Agent v${res.agent.publishedVersion ?? res.agent.version ?? 1}`);
      await refreshAgents(res.agent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发布失败');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleLifecycle(agent: SandboxAgentConfigDto, action: AgentLifecycleAction) {
    setLifecycleBusy(true);
    try {
      const res = await lifecycleMutation.mutateAsync({ id: agent.id, action });
      const label =
        action === 'disable'
          ? `已停用「${agent.name}」`
          : action === 'archive'
            ? `已归档「${agent.name}」`
            : `已恢复启用「${agent.name}」`;
      toast.success(label);
      await refreshAgents(editing?.id === agent.id ? res.agent : undefined);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : '状态切换失败（该 Agent 可能仍被应用或工作流引用）',
      );
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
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

  return {
    saving,
    lifecycleBusy,
    deleting,
    openCreate,
    openEdit,
    handleSave,
    handlePublishAgent,
    handleLifecycle,
    handleDelete,
  };
}
