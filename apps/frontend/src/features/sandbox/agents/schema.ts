import type { ResourceAvatarDto, ResourceLifecycleStatus } from '@studio/contracts';

export type AgentStatusFilter = 'all' | ResourceLifecycleStatus;

export const AGENT_STATUS_FILTERS: Array<{ value: AgentStatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'published', label: '已发布' },
  { value: 'draft', label: '草稿' },
  { value: 'disabled', label: '已停用' },
  { value: 'archived', label: '已归档' },
];

/** Agent 编辑抽屉表单模型：6 个 Tab 共享的受控字段集合 */
export interface AgentFormValues {
  agentId: string;
  name: string;
  summary: string;
  description: string;
  avatar: ResourceAvatarDto | null;
  category: string;
  tagsText: string;
  modelConfigId: string;
  systemPrompt: string;
  skillIds: string[];
  connectorIds: string[];
  allowedToolNames: string[];
  welcomeMessage: string;
  suggestedPrompts: string[];
  newPromptText: string;
  publishNote: string;
}

export const AGENT_FORM_REQUIRED_MESSAGE = '请填写 Agent 名称、模型配置和系统提示词';

/** 新建 Agent 的初始表单值：默认选中第一个可用模型配置 */
export function createDefaultAgentFormValues(defaultModelId: string): AgentFormValues {
  return {
    agentId: '',
    name: '',
    summary: '',
    description: '',
    avatar: null,
    category: '',
    tagsText: '',
    modelConfigId: defaultModelId,
    systemPrompt: '',
    skillIds: [],
    connectorIds: [],
    allowedToolNames: [],
    welcomeMessage: '',
    suggestedPrompts: [],
    newPromptText: '',
    publishNote: '',
  };
}

/** 提交校验与保存按钮禁用态共用的必填判定：名称、模型配置与系统提示词 */
export function isAgentFormReady(values: AgentFormValues): boolean {
  return Boolean(values.name.trim() && values.modelConfigId && values.systemPrompt.trim());
}
