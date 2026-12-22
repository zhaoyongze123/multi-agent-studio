import { z } from 'zod';
import {
  ContextReferenceLocatorSchema,
  ContextReferenceSchema,
  MAX_CONTEXT_REFERENCES,
  MAX_SUGGESTED_FOLLOWUPS,
  MessageIntentSchema,
  SuggestedFollowupSchema,
} from './references.js';
import { ModelRuntimeOptionsSchema } from './model-registry.js';

export const ResourceAvatarToneSchema = z.enum([
  'slate',
  'blue',
  'indigo',
  'cyan',
  'emerald',
  'amber',
  'violet',
  'rose',
]);
export type ResourceAvatarTone = z.infer<typeof ResourceAvatarToneSchema>;

export const ResourceAvatarSchema = z.object({
  kind: z.enum(['preset', 'image']).default('preset'),
  presetIcon: z.string().max(48).optional(),
  colorTone: ResourceAvatarToneSchema.optional(),
  imageUrl: z.string().max(600_000).optional(),
});
export type ResourceAvatarDto = z.infer<typeof ResourceAvatarSchema>;

export const ResourceIdentitySnapshotSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().optional(),
  avatar: ResourceAvatarSchema.nullable().optional(),
  version: z.number().int().positive().nullable().optional(),
  source: z.string().optional(),
});
export type ResourceIdentitySnapshot = z.infer<typeof ResourceIdentitySnapshotSchema>;

export const ResourceLifecycleStatusSchema = z.enum([
  'draft',
  'published',
  'disabled',
  'archived',
]);
export type ResourceLifecycleStatus = z.infer<typeof ResourceLifecycleStatusSchema>;

export const ApplicationStatusSchema = ResourceLifecycleStatusSchema;
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const ApplicationVisibilitySchema = z.enum(['all', 'roles', 'owner']);
export type ApplicationVisibility = z.infer<typeof ApplicationVisibilitySchema>;

export const WorkflowToolConfigSchema = z.object({
  toolAlias: z.string().max(80).optional(),
  toolDescription: z.string().max(400).optional(),
});
export type WorkflowToolConfig = z.infer<typeof WorkflowToolConfigSchema>;

export const ApplicationConfigSnapshotSchema = z.object({
  name: z.string().min(1),
  summary: z.string().default(''),
  description: z.string().default(''),
  avatar: ResourceAvatarSchema.nullable().default(null),
  category: z.string().default('通用助手'),
  tags: z.array(z.string()).default([]),
  workflowId: z.string().min(1),
  publishedVersionId: z.string().nullable().default(null),
  mainAgentId: z.string().min(1).nullable().default(null),
  mainAgentPrompt: z.string().max(4000).nullable().default(null),
  boundWorkflowIds: z.array(z.string().min(1)).default([]),
  workflowToolConfigs: z.record(WorkflowToolConfigSchema).optional(),
  welcomeMessage: z.string().max(1000).default(''),
  suggestedPrompts: z.array(z.string().max(240)).max(6).default([]),
  visibility: ApplicationVisibilitySchema.default('all'),
  allowedRoles: z.array(z.string()).default([]),
});
export type ApplicationConfigSnapshot = z.infer<typeof ApplicationConfigSnapshotSchema>;

export const ApplicationVersionSchema = z.object({
  version: z.number().int().positive(),
  publishedAt: z.string(),
  publishedBy: z.string(),
  note: z.string().max(300).optional(),
  snapshot: ApplicationConfigSnapshotSchema,
});
export type ApplicationVersionDto = z.infer<typeof ApplicationVersionSchema>;

export const ApplicationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().optional().default(''),
  description: z.string(),
  icon: z.string().nullable().default(null),
  avatar: ResourceAvatarSchema.nullable().optional().default(null),
  category: z.string().optional().default('通用助手'),
  tags: z.array(z.string()).optional().default([]),
  workflowId: z.string().min(1),
  publishedVersionId: z.string().nullable().default(null),
  mainAgentId: z.string().min(1).nullable().optional(),
  mainAgentPrompt: z.string().max(4000).nullable().optional(),
  boundWorkflowIds: z.array(z.string().min(1)).optional(),
  workflowToolConfigs: z.record(WorkflowToolConfigSchema).optional(),
  welcomeMessage: z.string().max(1000).optional().default(''),
  suggestedPrompts: z.array(z.string().max(240)).max(6).optional().default([]),
  visibility: ApplicationVisibilitySchema.optional().default('all'),
  allowedRoles: z.array(z.string()).optional().default([]),
  status: ApplicationStatusSchema,
  currentVersion: z.number().int().positive().optional().default(1),
  publishedAppVersion: z.number().int().positive().nullable().optional().default(null),
  hasUnpublishedChanges: z.boolean().optional().default(false),
  publishedConfigSnapshot: ApplicationConfigSnapshotSchema.nullable().optional().default(null),
  versions: z.array(ApplicationVersionSchema).optional().default([]),
  ownerId: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ApplicationDto = z.infer<typeof ApplicationSchema>;

export const CreateApplicationRequestSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1).max(120),
  summary: z.string().max(200).default(''),
  description: z.string().max(2000).default(''),
  icon: z.string().max(64).nullable().optional(),
  avatar: ResourceAvatarSchema.nullable().optional(),
  category: z.string().max(64).default('通用助手'),
  tags: z.array(z.string().max(40)).max(12).default([]),
  workflowId: z.string().min(1),
  publishedVersionId: z.string().nullable().optional(),
  mainAgentId: z.string().min(1).max(120).nullable().optional(),
  mainAgentPrompt: z.string().max(4000).nullable().optional(),
  boundWorkflowIds: z.array(z.string().min(1)).max(20).optional(),
  workflowToolConfigs: z.record(WorkflowToolConfigSchema).optional(),
  welcomeMessage: z.string().max(1000).default(''),
  suggestedPrompts: z.array(z.string().max(240)).max(6).default([]),
  visibility: ApplicationVisibilitySchema.default('all'),
  allowedRoles: z.array(z.string().max(40)).max(12).default([]),
  status: ApplicationStatusSchema.default('draft'),
});

export type CreateApplicationRequest = z.infer<typeof CreateApplicationRequestSchema>;

export const UpdateApplicationRequestSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  summary: z.string().max(200).optional(),
  description: z.string().max(2000).optional(),
  icon: z.string().max(64).nullable().optional(),
  avatar: ResourceAvatarSchema.nullable().optional(),
  category: z.string().max(64).optional(),
  tags: z.array(z.string().max(40)).max(12).optional(),
  workflowId: z.string().min(1).optional(),
  publishedVersionId: z.string().nullable().optional(),
  mainAgentId: z.string().min(1).max(120).nullable().optional(),
  mainAgentPrompt: z.string().max(4000).nullable().optional(),
  boundWorkflowIds: z.array(z.string().min(1)).max(20).optional(),
  workflowToolConfigs: z.record(WorkflowToolConfigSchema).optional(),
  welcomeMessage: z.string().max(1000).optional(),
  suggestedPrompts: z.array(z.string().max(240)).max(6).optional(),
  visibility: ApplicationVisibilitySchema.optional(),
  allowedRoles: z.array(z.string().max(40)).max(12).optional(),
  status: ApplicationStatusSchema.optional(),
});

export type UpdateApplicationRequest = z.infer<typeof UpdateApplicationRequestSchema>;

export const ConversationSchema = z.object({
  id: z.string().min(1),
  applicationId: z.string().min(1),
  title: z.string().min(1),
  pinned: z.boolean().optional().default(false),
  mainAgentSessionCode: z.string().nullable().optional(),
  createdBy: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ConversationDto = z.infer<typeof ConversationSchema>;

export const CreateConversationRequestSchema = z.object({
  title: z.string().min(1).max(200).optional(),
});

export type CreateConversationRequest = z.infer<typeof CreateConversationRequestSchema>;

export const UpdateConversationRequestSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    pinned: z.boolean().optional(),
  })
  .refine((data) => data.title !== undefined || data.pinned !== undefined, {
    message: '至少需要提供一个更新字段',
  });

export type UpdateConversationRequest = z.infer<typeof UpdateConversationRequestSchema>;

export const MessageFeedbackRequestSchema = z.object({
  rating: z.enum(['up', 'down']).nullable(),
  comment: z.string().max(1000).optional(),
});

export type MessageFeedbackRequest = z.infer<typeof MessageFeedbackRequestSchema>;

export const UpdateArtifactRequestSchema = z.object({
  contentText: z.string().max(2_000_000),
});

export type UpdateArtifactRequest = z.infer<typeof UpdateArtifactRequestSchema>;

export const MessageRoleSchema = z.enum(['user', 'assistant', 'system']);
export type MessageRole = z.infer<typeof MessageRoleSchema>;

export const AttachmentRefSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  messageId: z.string().nullable().default(null),
  name: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  previewText: z.string().default(''),
  createdAt: z.string(),
});

export type AttachmentRefDto = z.infer<typeof AttachmentRefSchema>;

export const UploadAttachmentRequestSchema = z.object({
  name: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120).default('text/plain'),
  contentText: z.string().max(2_000_000),
  contentBase64: z.string().max(15_000_000).optional(),
});

export type UploadAttachmentRequest = z.infer<typeof UploadAttachmentRequestSchema>;

export const StatusCategorySchema = z.enum(['execution', 'outcome', 'entity']);
export type StatusCategory = z.infer<typeof StatusCategorySchema>;

export const StatusToneSchema = z.enum(['default', 'info', 'success', 'warning', 'danger']);
export type StatusTone = z.infer<typeof StatusToneSchema>;

export interface EntityStatusMeta {
  label: string;
  tone: StatusTone;
}

/**
 * 单一事实来源：三类状态体系中的「业务对象状态」语义映射
 * - submitted / processing 等流转中状态归为 info（不与终态 approved 混用绿色）
 * - pending / waiting 等待处理状态归为 warning
 * - approved / active / completed 等终态正向结果归为 success
 * - rejected / voided / failed 等负向终态归为 danger
 */
export const ENTITY_STATUS_TAXONOMY: Record<string, EntityStatusMeta> = {
  submitted: { label: '已提交', tone: 'info' },
  in_review: { label: '审批中', tone: 'info' },
  processing: { label: '处理中', tone: 'info' },
  pending: { label: '待审批', tone: 'warning' },
  waiting: { label: '待处理', tone: 'warning' },
  approved: { label: '已批准', tone: 'success' },
  passed: { label: '核验通过', tone: 'success' },
  rejected: { label: '已驳回', tone: 'danger' },
  cancelled: { label: '已撤销', tone: 'default' },
};

export function resolveEntityStatusMeta(rawStatus?: string | null): EntityStatusMeta {
  const normalized = (rawStatus ?? '').trim().toLowerCase();
  if (!normalized) return { label: '已提交', tone: 'info' };
  return ENTITY_STATUS_TAXONOMY[normalized] ?? { label: rawStatus!.trim(), tone: 'info' };
}

export const ConversationTextPartSchema = z.object({
  kind: z.literal('text'),
  id: z.string().min(1).optional(),
  phase: z.enum(['intro', 'progress', 'reply', 'conclusion', 'status', 'fallback_summary']).optional(),
  text: z.string(),
  sourceRunId: z.string().min(1).optional(),
});

export const ConversationToolCallPartSchema = z.object({
  kind: z.literal('tool_call'),
  callId: z.string().min(1),
  toolName: z.string().min(1),
  status: z.enum(['running', 'completed', 'failed']),
  summary: z.string().optional(),
  runId: z.string().optional(),
  args: z.record(z.unknown()).optional(),
  result: z.unknown().optional(),
  error: z.string().optional(),
  durationMs: z.number().nonnegative().optional(),
  connectorId: z.string().optional(),
});

export const ConversationWorkflowCallPartSchema = z.object({
  kind: z.literal('workflow_call'),
  callId: z.string().min(1),
  toolName: z.string().min(1),
  workflowId: z.string().min(1),
  workflowName: z.string().min(1),
  runId: z.string().min(1),
  status: z.enum(['accepted', 'running', 'completed', 'failed', 'cancelled']),
});

export const ConversationArtifactPartSchema = z.object({
  kind: z.literal('artifact'),
  artifactId: z.string().min(1),
  runId: z.string().min(1).optional(),
  name: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().nonnegative().default(0),
  version: z.number().int().positive().default(1),
});

export const ConversationCitationPartSchema = z.object({
  kind: z.literal('citation'),
  id: z.string().min(1),
  refType: z.enum(['artifact', 'execution', 'entity']),
  label: z.string().min(1),
  detail: z.string().optional(),
  runId: z.string().min(1).optional(),
  artifactId: z.string().min(1).optional(),
  nodeId: z.string().min(1).optional(),
  nodeLabel: z.string().min(1).optional(),
  invocationId: z.string().min(1).optional(),
  attempt: z.number().int().positive().optional(),
  round: z.number().int().positive().optional(),
  dataRevision: z.union([z.number(), z.string()]).optional(),
  excerpt: z.string().optional(),
  metrics: z.record(z.string()).optional(),
  entityType: z.string().min(1).optional(),
  entityId: z.string().min(1).optional(),
  /** 文件类来源的版本、类型与定位信息（按文件格式解析，供打开正确文件/位置与来源追问使用） */
  version: z.number().int().positive().optional(),
  mimeType: z.string().min(1).optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  locator: ContextReferenceLocatorSchema.optional(),
  payload: z.record(z.unknown()).optional(),
});

export type ConversationCitationPartDto = z.infer<typeof ConversationCitationPartSchema>;

export const ConversationStructuredResultPartSchema = z.object({
  kind: z.literal('structured_result'),
  id: z.string().min(1).optional(),
  runId: z.string().min(1).optional(),
  title: z.string().optional(),
  output: z.record(z.unknown()),
});

export const ConversationBusinessEntityPartSchema = z.object({
  kind: z.literal('business_entity'),
  id: z.string().min(1).optional(),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  title: z.string().min(1),
  status: z.string().min(1),
  statusLabel: z.string().min(1).optional(),
  statusTone: StatusToneSchema.optional(),
  runId: z.string().min(1).optional(),
  fields: z
    .array(
      z.object({
        label: z.string().min(1),
        value: z.string(),
      }),
    )
    .optional(),
});

export const ConversationImagePartSchema = z.object({
  kind: z.literal('image'),
  id: z.string().min(1).optional(),
  url: z.string().min(1),
  alt: z.string().optional(),
  caption: z.string().optional(),
  mimeType: z.string().optional(),
});

export const ConversationErrorPartSchema = z.object({
  kind: z.literal('error'),
  id: z.string().min(1).optional(),
  message: z.string().min(1),
  code: z.string().optional(),
  recoverable: z.boolean().optional(),
});

export const ConversationMessagePartSchema = z.discriminatedUnion('kind', [
  ConversationTextPartSchema,
  ConversationToolCallPartSchema,
  ConversationWorkflowCallPartSchema,
  ConversationArtifactPartSchema,
  ConversationCitationPartSchema,
  ConversationStructuredResultPartSchema,
  ConversationBusinessEntityPartSchema,
  ConversationImagePartSchema,
  ConversationErrorPartSchema,
]);

export type ConversationMessagePartDto = z.infer<typeof ConversationMessagePartSchema>;

export const MessageSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  role: MessageRoleSchema,
  content: z.string(),
  runId: z.string().nullable().default(null),
  metadata: z.record(z.unknown()).nullable().default(null),
  attachments: z.array(AttachmentRefSchema).default([]),
  /** 用户消息附带的引用快照；历史消息缺省时按空数组处理 */
  references: z.array(ContextReferenceSchema).optional(),
  /** 用户消息操作意图；历史消息缺省时按 ask 处理 */
  intent: MessageIntentSchema.optional(),
  /** 助手回答的动态推荐追问；历史消息缺省时为空 */
  suggestedFollowups: z.array(SuggestedFollowupSchema).max(MAX_SUGGESTED_FOLLOWUPS).optional(),
  createdAt: z.string(),
});

export type MessageDto = z.infer<typeof MessageSchema>;

export const ConversationStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('message.created'),
    conversationId: z.string(),
    message: MessageSchema,
  }),
  z.object({
    type: z.literal('message.updated'),
    conversationId: z.string(),
    message: MessageSchema,
  }),
  z.object({
    type: z.literal('message.delta'),
    conversationId: z.string(),
    messageId: z.string(),
    delta: z.string(),
    partId: z.string().optional(),
  }),
  z.object({
    type: z.literal('message.tool_call'),
    conversationId: z.string(),
    messageId: z.string(),
    part: ConversationToolCallPartSchema,
  }),
  z.object({
    type: z.literal('message.workflow_started'),
    conversationId: z.string(),
    messageId: z.string(),
    runId: z.string(),
    workflowId: z.string(),
    workflowName: z.string(),
    part: ConversationWorkflowCallPartSchema,
  }),
  z.object({
    type: z.literal('message.completed'),
    conversationId: z.string(),
    message: MessageSchema,
  }),
]);

export type ConversationStreamEvent = z.infer<typeof ConversationStreamEventSchema>;

export const SendMessageRequestSchema = z
  .object({
    content: z.string().max(10000).default(''),
    input: z.record(z.unknown()).optional(),
    attachmentIds: z.array(z.string().min(1)).max(20).optional(),
    /** 消息引用（消息片段、产物、执行记录、附件）；与结构化 input 独立，不触发直接启动工作流 */
    references: z.array(ContextReferenceSchema).max(MAX_CONTEXT_REFERENCES).optional(),
    /** 操作意图；缺省为普通对话 ask */
    intent: MessageIntentSchema.optional(),
    /** 执行类意图（execute）的用户明确确认标记；未确认的执行请求由服务端拒绝 */
    confirmed: z.boolean().optional(),
    /** 客户端幂等键：同一逻辑请求重复提交不重复写入消息或启动任务 */
    clientRequestId: z.string().min(6).max(120).optional(),
    /** 运行时模型选择与推理/多模态参数 */
    modelOptions: ModelRuntimeOptionsSchema.optional(),
  })
  .refine(
    (v) => v.content.trim().length > 0 || (v.attachmentIds !== undefined && v.attachmentIds.length > 0),
    {
      message: '请输入消息内容或至少添加一个附件',
      path: ['content'],
    },
  );

export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const UserRoleSchema = z.enum(['end_user', 'designer', 'operator', 'admin']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserStatusSchema = z.enum(['active', 'disabled']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const UserDtoSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  email: z.string(),
  role: UserRoleSchema,
  status: UserStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type UserDto = z.infer<typeof UserDtoSchema>;

export const CurrentUserSchema = z.object({
  user: UserDtoSchema,
  canAccessStudio: z.boolean(),
  canManageUsers: z.boolean(),
});

export type CurrentUserDto = z.infer<typeof CurrentUserSchema>;

export const CreateUserRequestSchema = z.object({
  id: z.string().min(1).max(120),
  displayName: z.string().min(1).max(120),
  email: z.string().max(200).default(''),
  role: UserRoleSchema.default('end_user'),
  status: UserStatusSchema.default('active'),
});

export type CreateUserRequest = z.infer<typeof CreateUserRequestSchema>;

export const UpdateUserRequestSchema = z.object({
  displayName: z.string().min(1).max(120).optional(),
  email: z.string().max(200).optional(),
  role: UserRoleSchema.optional(),
  status: UserStatusSchema.optional(),
});

export type UpdateUserRequest = z.infer<typeof UpdateUserRequestSchema>;
