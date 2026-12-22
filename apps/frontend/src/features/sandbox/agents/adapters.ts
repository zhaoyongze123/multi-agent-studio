import type { ResourceLifecycleStatus } from '@studio/contracts';
import type { SandboxAgentConfigDto, SaveSandboxAgentPayload } from '../api';
import type { AgentFormValues } from './schema';

/** 兼容旧数据：未返回 status 时按 enabled 推导生命周期状态 */
export function resolveAgentStatus(agent: SandboxAgentConfigDto): ResourceLifecycleStatus {
  if (agent.status) return agent.status;
  return agent.enabled ? 'published' : 'disabled';
}

/** 标签输入按中英文逗号/顿号拆分并去重，保持首次出现顺序 */
export function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

/** DTO → 表单模型：编辑时回填 Agent 字段并清空临时输入 */
export function toAgentFormValues(agent: SandboxAgentConfigDto): AgentFormValues {
  return {
    agentId: agent.id,
    name: agent.name,
    summary: agent.summary ?? '',
    description: agent.description,
    avatar: agent.avatar ?? null,
    category: agent.category ?? '',
    tagsText: (agent.tags ?? []).join(', '),
    modelConfigId: agent.modelConfigId,
    systemPrompt: agent.systemPrompt,
    skillIds: [...agent.skillIds],
    connectorIds: [...agent.connectorIds],
    allowedToolNames: [...agent.allowedToolNames],
    welcomeMessage: agent.welcomeMessage ?? '',
    suggestedPrompts: [...(agent.suggestedPrompts ?? [])],
    newPromptText: '',
    publishNote: '',
  };
}

/** 保存与发布共用的配置字段（不含状态与 ID） */
function toAgentConfigPayload(values: AgentFormValues) {
  return {
    name: values.name.trim(),
    summary: values.summary.trim(),
    description: values.description.trim(),
    avatar: values.avatar,
    category: values.category.trim(),
    tags: parseTags(values.tagsText),
    modelConfigId: values.modelConfigId,
    systemPrompt: values.systemPrompt.trim(),
    skillIds: values.skillIds,
    connectorIds: values.connectorIds,
    allowedToolNames: values.allowedToolNames,
    welcomeMessage: values.welcomeMessage.trim(),
    suggestedPrompts: values.suggestedPrompts,
  };
}

/** 表单模型 → 创建 Agent 请求：始终创建为草稿并保留 enabled 兼容字段 */
export function toCreateAgentPayload(values: AgentFormValues): SaveSandboxAgentPayload {
  const id = values.agentId.trim();
  return {
    ...(id ? { id } : {}),
    ...toAgentConfigPayload(values),
    status: 'draft',
    enabled: false,
  };
}

/** 表单模型 → 保存草稿请求：enabled 跟随当前已发布状态，避免保存草稿误改线上启用态 */
export function toUpdateAgentPayload(
  values: AgentFormValues,
  editing: SandboxAgentConfigDto,
): Partial<SaveSandboxAgentPayload> {
  return {
    ...toAgentConfigPayload(values),
    enabled: resolveAgentStatus(editing) === 'published',
  };
}

/** 表单模型 → 发布前同步配置请求：不携带 enabled，发布状态由 publish 接口接管 */
export function toPublishAgentPayload(values: AgentFormValues): Partial<SaveSandboxAgentPayload> {
  return toAgentConfigPayload(values);
}
