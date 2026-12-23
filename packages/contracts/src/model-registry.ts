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

export const AssetKindSchema = z.enum(['system', 'user']);
export type ModelAssetKind = z.infer<typeof AssetKindSchema>;

export const ModelDefinitionSchema = z.object({
  id: z.string().min(1),
  providerId: z.string().min(1),
  providerName: z.string().min(1),
  /** 供应商侧真实模型标识（如 deepseek-chat），与内部定义 ID 分离 */
  modelId: z.string().min(1),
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
  assetKind: AssetKindSchema.default('user'),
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

/** 供应商 Logo：支持内置品牌 Logo 路径或公网 HTTPS 图片地址，禁止脚本/数据协议注入 */
export const ModelProviderLogoSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) =>
      value === '' ||
      /^\/logos\/providers\/[a-zA-Z0-9._-]+$/.test(value) ||
      /^https:\/\/[^\s]+$/i.test(value),
    { message: 'Logo 仅支持内置 Logo 路径或 HTTPS 图片地址' },
  );

export const ModelProviderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  protocol: ModelProviderProtocolSchema,
  baseUrl: z.string().min(1),
  /** 供应商品牌 Logo（内置静态路径或 HTTPS 地址） */
  logo: ModelProviderLogoSchema.default(''),
  /** 可选的服务端密钥环境变量引用（仅保存变量名，不落库明文） */
  apiKeyEnvRef: z.string(),
  hasApiKey: z.boolean(),
  enabled: z.boolean(),
  status: z.enum(['connected', 'untested', 'error', 'disabled']),
  lastTestedAt: z.string().nullable().optional(),
  lastError: z.string().nullable().optional(),
  assetKind: AssetKindSchema.default('user'),
});

export type ModelProviderDto = z.infer<typeof ModelProviderSchema>;

export const CreateModelProviderRequestSchema = z.object({
  /** 可选：系统资产安装或迁移时保留稳定供应商 ID */
  id: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{2,64}$/)
    .optional(),
  name: z.string().min(1).max(100),
  protocol: ModelProviderProtocolSchema.default('openai-compatible'),
  baseUrl: z.string().url(),
  logo: ModelProviderLogoSchema.optional(),
  apiKeyEnvRef: z.string().max(80).default(''),
  apiKey: z.string().optional(),
  enabled: z.boolean().optional(),
  assetKind: AssetKindSchema.default('user'),
});
export type CreateModelProviderRequest = z.infer<typeof CreateModelProviderRequestSchema>;

export const UpdateModelProviderRequestSchema = CreateModelProviderRequestSchema.partial();
export type UpdateModelProviderRequest = z.infer<typeof UpdateModelProviderRequestSchema>;

export const CreateModelDefinitionRequestSchema = z.object({
  /** 可选：安装系统资产或迁移旧配置时保留稳定 ID */
  id: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{2,64}$/)
    .optional(),
  providerId: z.string().min(1),
  modelId: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  brand: ModelBrandSchema.default('custom'),
  contextWindow: z.number().int().positive().default(65536),
  capabilities: ModelCapabilitiesSchema,
  defaultParams: ModelDefinitionSchema.shape.defaultParams,
  enabled: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  assetKind: AssetKindSchema.default('user'),
});
export type CreateModelDefinitionRequest = z.infer<typeof CreateModelDefinitionRequestSchema>;

export const UpdateModelDefinitionRequestSchema = CreateModelDefinitionRequestSchema.omit({
  id: true,
  providerId: true,
  assetKind: true,
}).partial();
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
