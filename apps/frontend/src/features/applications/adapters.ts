import type {
  ApplicationDto,
  ApplicationVisibility,
  CreateApplicationRequest,
  ResourceAvatarDto,
  UpdateApplicationRequest,
  UserRole,
  WorkflowToolConfig,
} from '@studio/contracts';
import { DEFAULT_ALLOWED_ROLES, parseTagsInput, type ApplicationEditorModel } from './schema';

/** 应用请求体：草稿保存、发布前置落盘与创建共用同一结构 */
export interface ApplicationPayload {
  name: string;
  summary: string;
  description: string;
  avatar: ResourceAvatarDto | null;
  category: string;
  tags: string[];
  workflowId: string;
  boundWorkflowIds: string[];
  workflowToolConfigs: Record<string, WorkflowToolConfig>;
  mainAgentId: string | null;
  mainAgentPrompt: string | null;
  welcomeMessage: string;
  suggestedPrompts: string[];
  visibility: ApplicationVisibility;
  allowedRoles: UserRole[];
}

/** DTO → 编辑器模型：编辑已有应用时回填全部配置字段 */
export function toEditorModelFromApp(app: ApplicationDto): ApplicationEditorModel {
  return {
    name: app.name,
    summary: app.summary ?? '',
    description: app.description,
    avatar: app.avatar ?? null,
    category: app.category ?? '',
    tagsText: (app.tags ?? []).join(', '),
    workflowId: app.workflowId,
    boundWorkflowIds: app.boundWorkflowIds?.length ? app.boundWorkflowIds : [app.workflowId],
    workflowToolConfigs: app.workflowToolConfigs ?? {},
    mainAgentId: app.mainAgentId ?? '',
    mainAgentPrompt: app.mainAgentPrompt ?? '',
    welcomeMessage: app.welcomeMessage ?? '',
    suggestedPrompts: [...(app.suggestedPrompts ?? [])],
    visibility: app.visibility ?? 'all',
    allowedRoles: app.allowedRoles?.length
      ? (app.allowedRoles as UserRole[])
      : [...DEFAULT_ALLOWED_ROLES],
  };
}

/**
 * 编辑器模型 → 应用请求体：唯一组装入口。
 * 主工作流始终并入可编排工作流集合，保证 boundWorkflowIds 覆盖 workflowId。
 */
export function buildApplicationPayload(model: ApplicationEditorModel): ApplicationPayload {
  return {
    name: model.name.trim(),
    summary: model.summary.trim(),
    description: model.description.trim(),
    avatar: model.avatar,
    category: model.category.trim(),
    tags: parseTagsInput(model.tagsText),
    workflowId: model.workflowId,
    boundWorkflowIds: Array.from(new Set([model.workflowId, ...model.boundWorkflowIds])),
    workflowToolConfigs: model.workflowToolConfigs,
    mainAgentId: model.mainAgentId || null,
    mainAgentPrompt: model.mainAgentPrompt.trim() || null,
    welcomeMessage: model.welcomeMessage.trim(),
    suggestedPrompts: model.suggestedPrompts,
    visibility: model.visibility,
    allowedRoles: model.allowedRoles,
  };
}

/** 创建应用请求：在共用请求体上固定草稿态 */
export function toCreateApplicationRequest(payload: ApplicationPayload): CreateApplicationRequest {
  return { ...payload, status: 'draft' };
}

/** 更新应用请求：与 UpdateApplicationRequest 字段对齐 */
export function toUpdateApplicationRequest(payload: ApplicationPayload): UpdateApplicationRequest {
  return { ...payload };
}
