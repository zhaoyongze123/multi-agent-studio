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

export const ModelDefinitionSchema = z.object({
  id: z.string().min(1),
  providerId: z.string().min(1),
  providerName: z.string().min(1),
  brand: z.enum(['deepseek', 'openai', 'anthropic', 'qwen', 'google', 'custom']).default('custom'),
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
