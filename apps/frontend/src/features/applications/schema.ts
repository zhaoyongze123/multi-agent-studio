import type {
  ApplicationStatus,
  ApplicationVisibility,
  ResourceAvatarDto,
  UserRole,
  WorkflowToolConfig,
} from '@studio/contracts';

export type StatusFilter = 'all' | ApplicationStatus;

export const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'published', label: '已发布' },
  { value: 'draft', label: '草稿' },
  { value: 'disabled', label: '已停用' },
  { value: 'archived', label: '已归档' },
];

export const ROLE_OPTIONS: Array<{ role: UserRole; label: string }> = [
  { role: 'end_user', label: '业务用户 (end_user)' },
  { role: 'operator', label: '运维操作员 (operator)' },
  { role: 'designer', label: '流程设计师 (designer)' },
  { role: 'admin', label: '平台管理员 (admin)' },
];

export const VISIBILITY_OPTIONS: Array<{ value: ApplicationVisibility; label: string }> = [
  { value: 'all', label: '全部登录用户可见' },
  { value: 'roles', label: '仅指定角色可见' },
  { value: 'owner', label: '仅创建人与管理员可见' },
];

export const DEFAULT_ALLOWED_ROLES: UserRole[] = ['end_user', 'operator', 'designer', 'admin'];

export const DEFAULT_CATEGORY = '业务协作';

export const DEFAULT_AVATAR: ResourceAvatarDto = {
  kind: 'preset',
  presetIcon: 'layers',
  colorTone: 'indigo',
};

export const APPLICATION_TABS: Array<{ value: string; label: string; testId: string }> = [
  { value: 'basic', label: '基础信息', testId: 'app-tab-basic' },
  { value: 'agent', label: '主 Agent', testId: 'app-tab-agent' },
  { value: 'workflows', label: '工作流能力', testId: 'app-tab-workflows' },
  { value: 'experience', label: '对话体验', testId: 'app-tab-experience' },
  { value: 'permissions', label: '权限与可见范围', testId: 'app-tab-permissions' },
  { value: 'versions', label: '版本与发布管理', testId: 'app-tab-versions' },
];

export function parseTagsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、]/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  );
}

/** 应用配置编辑器模型：抽屉内 6 个 Tab 的单一表单状态事实源 */
export interface ApplicationEditorModel {
  name: string;
  summary: string;
  description: string;
  avatar: ResourceAvatarDto | null;
  category: string;
  tagsText: string;
  workflowId: string;
  boundWorkflowIds: string[];
  workflowToolConfigs: Record<string, WorkflowToolConfig>;
  mainAgentId: string;
  mainAgentPrompt: string;
  welcomeMessage: string;
  suggestedPrompts: string[];
  visibility: ApplicationVisibility;
  allowedRoles: UserRole[];
}

/** 新建应用的默认编辑器模型，默认主工作流取当前工作流目录首项 */
export function createEmptyEditorModel(defaultWorkflowId = ''): ApplicationEditorModel {
  return {
    name: '',
    summary: '',
    description: '',
    avatar: { ...DEFAULT_AVATAR },
    category: DEFAULT_CATEGORY,
    tagsText: '',
    workflowId: defaultWorkflowId,
    boundWorkflowIds: defaultWorkflowId ? [defaultWorkflowId] : [],
    workflowToolConfigs: {},
    mainAgentId: '',
    mainAgentPrompt: '',
    welcomeMessage: '',
    suggestedPrompts: [],
    visibility: 'all',
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  };
}

/** 保存草稿与发布的前置校验：应用名称与主工作流为必填 */
export function canSaveEditorModel(model: ApplicationEditorModel): boolean {
  return Boolean(model.name.trim() && model.workflowId);
}
