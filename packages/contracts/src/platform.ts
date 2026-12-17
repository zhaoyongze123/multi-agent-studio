import { z } from 'zod';

export const ApplicationStatusSchema = z.enum(['draft', 'published', 'archived']);
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const ApplicationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  icon: z.string().nullable().default(null),
  workflowId: z.string().min(1),
  publishedVersionId: z.string().nullable().default(null),
  status: ApplicationStatusSchema,
  ownerId: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ApplicationDto = z.infer<typeof ApplicationSchema>;

export const CreateApplicationRequestSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(1000).default(''),
  icon: z.string().max(64).nullable().optional(),
  workflowId: z.string().min(1),
  publishedVersionId: z.string().nullable().optional(),
  status: ApplicationStatusSchema.default('published'),
});

export type CreateApplicationRequest = z.infer<typeof CreateApplicationRequestSchema>;

export const UpdateApplicationRequestSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  icon: z.string().max(64).nullable().optional(),
  workflowId: z.string().min(1).optional(),
  publishedVersionId: z.string().nullable().optional(),
  status: ApplicationStatusSchema.optional(),
});

export type UpdateApplicationRequest = z.infer<typeof UpdateApplicationRequestSchema>;

export const ConversationSchema = z.object({
  id: z.string().min(1),
  applicationId: z.string().min(1),
  title: z.string().min(1),
  createdBy: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ConversationDto = z.infer<typeof ConversationSchema>;

export const CreateConversationRequestSchema = z.object({
  title: z.string().min(1).max(200).optional(),
});

export type CreateConversationRequest = z.infer<typeof CreateConversationRequestSchema>;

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
});

export type UploadAttachmentRequest = z.infer<typeof UploadAttachmentRequestSchema>;

export const MessageSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  role: MessageRoleSchema,
  content: z.string(),
  runId: z.string().nullable().default(null),
  metadata: z.record(z.unknown()).nullable().default(null),
  attachments: z.array(AttachmentRefSchema).default([]),
  createdAt: z.string(),
});

export type MessageDto = z.infer<typeof MessageSchema>;

export const SendMessageRequestSchema = z.object({
  content: z.string().min(1).max(10000),
  input: z.record(z.unknown()).optional(),
  attachmentIds: z.array(z.string().min(1)).max(20).optional(),
});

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
