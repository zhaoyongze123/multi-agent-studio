import { z } from 'zod';

export const ModelCapabilitiesSchema = z.object({
  vision: z.boolean(),
  tools: z.boolean(),
  reasoning: z.boolean(),
  structuredOutput: z.boolean(),
});

export type ModelCapabilitiesDto = z.infer<typeof ModelCapabilitiesSchema>;

export const ReasoningEffortSchema = z.enum(['low', 'medium', 'high']);
export type ReasoningEffort = z.infer<typeof ReasoningEffortSchema>;

export const ModelBrandSchema = z.enum([
  'deepseek',
  'openai',
  'anthropic',
  'qwen',
  'google',
  'custom',
]);
export type ModelBrand = z.infer<typeof ModelBrandSchema>;

export const ModelDefinitionSchema = z.object({
  id: z.string().min(1),
  providerId: z.string().min(1),
  providerName: z.string().min(1),
  brand: ModelBrandSchema.default('custom'),
  name: z.string().min(1),
  contextWindow: z.number().int().positive(),
  capabilities: ModelCapabilitiesSchema,
  defaultParams: z
    .object({
      temperature: z.number().min(0).max(2).optional(),
      topP: z.number().min(0).max(1).optional(),
      maxTokens: z.number().int().positive().optional(),
      reasoningEffort: ReasoningEffortSchema.optional(),
    })
    .optional(),
  source: z.enum(['sandbox', 'workbench']),
  configured: z.boolean().default(true),
  enabled: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  discovered: z.boolean().default(false),
});

export type ModelDefinitionDto = z.infer<typeof ModelDefinitionSchema>;

export const ModelRuntimeOptionsSchema = z.object({
  modelId: z.string().min(1).optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  enableVision: z.boolean().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
});

export type ModelRuntimeOptionsDto = z.infer<typeof ModelRuntimeOptionsSchema>;

export const ModelProviderProtocolSchema = z.enum([
  'openai-compatible',
  'deepseek',
  'openai',
  'anthropic',
  'google',
]);
export type ModelProviderProtocol = z.infer<typeof ModelProviderProtocolSchema>;

export const ModelProviderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  protocol: ModelProviderProtocolSchema,
  baseUrl: z.string().min(1),
  apiKeyEnvRef: z.string().min(1),
  hasApiKey: z.boolean(),
  enabled: z.boolean(),
  status: z.enum(['connected', 'untested', 'error', 'disabled']),
  lastTestedAt: z.string().nullable().optional(),
  lastError: z.string().nullable().optional(),
});

export type ModelProviderDto = z.infer<typeof ModelProviderSchema>;

export const CreateModelProviderRequestSchema = z.object({
  name: z.string().min(1).max(100),
  protocol: ModelProviderProtocolSchema.default('openai-compatible'),
  baseUrl: z.string().url(),
  apiKeyEnvRef: z.string().min(1).max(80).default('DEEPSEEK_API_KEY'),
  apiKey: z.string().optional(),
  enabled: z.boolean().optional(),
});
export type CreateModelProviderRequest = z.infer<typeof CreateModelProviderRequestSchema>;

export const UpdateModelProviderRequestSchema = CreateModelProviderRequestSchema.partial();
export type UpdateModelProviderRequest = z.infer<typeof UpdateModelProviderRequestSchema>;

export const CreateModelDefinitionRequestSchema = z.object({
  providerId: z.string().min(1),
  modelId: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  brand: ModelBrandSchema.default('custom'),
  contextWindow: z.number().int().positive().default(65536),
  capabilities: ModelCapabilitiesSchema,
  defaultParams: ModelDefinitionSchema.shape.defaultParams,
  enabled: z.boolean().default(true),
  isDefault: z.boolean().default(false),
});
export type CreateModelDefinitionRequest = z.infer<typeof CreateModelDefinitionRequestSchema>;

export const UpdateModelDefinitionRequestSchema = CreateModelDefinitionRequestSchema.partial();
export type UpdateModelDefinitionRequest = z.infer<typeof UpdateModelDefinitionRequestSchema>;

export const ModelPlaygroundRequestSchema = z.object({
  modelId: z.string().min(1),
  systemPrompt: z.string().max(4000).optional(),
  prompt: z.string().min(1).max(8000),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().max(32768).optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  attachmentIds: z.array(z.string().min(1)).max(10).optional(),
});
export type ModelPlaygroundRequest = z.infer<typeof ModelPlaygroundRequestSchema>;

export interface ModelPlaygroundResponse {
  ok: boolean;
  modelId: string;
  providerName: string;
  content: string;
  reasoningContent?: string;
  ttftMs: number | null;
  durationMs: number;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null;
  error?: string;
}
