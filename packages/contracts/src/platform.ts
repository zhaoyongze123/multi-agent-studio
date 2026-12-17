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

export const MessageSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  role: MessageRoleSchema,
  content: z.string(),
  runId: z.string().nullable().default(null),
  metadata: z.record(z.unknown()).nullable().default(null),
  createdAt: z.string(),
});

export type MessageDto = z.infer<typeof MessageSchema>;

export const SendMessageRequestSchema = z.object({
  content: z.string().min(1).max(10000),
  input: z.record(z.unknown()).optional(),
});

export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;
