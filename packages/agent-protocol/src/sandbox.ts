import { z } from 'zod';

/**
 * Agent Provider 运行模式：
 * - `workbench`：生产模式，仅连接 Workbench 正式能力（严格禁止回退到 Sandbox）
 * - `sandbox`：独立测试平台模式，启用 Agent Sandbox 配置与单 Agent Playground
 */
export const AgentProviderModeSchema = z.enum(['workbench', 'sandbox']);
export type AgentProviderMode = z.infer<typeof AgentProviderModeSchema>;

/**
 * 允许在 ModelConfig 中引用的服务端环境变量名白名单。
 * 绝不允许任意环境变量名（如 DATABASE_URL）被模型配置读取，也不允许落库明文密钥。
 */
export const DEFAULT_ALLOWED_API_KEY_ENV_REFS = [
  'DEEPSEEK_API_KEY',
  'OPENAI_API_KEY',
  'SANDBOX_MODEL_API_KEY',
] as const;

export const SANDBOX_DEFAULT_MODEL_NAME = 'deepseek-flash';

export function isAllowedApiKeyEnvRef(
  envRef: string,
  allowedList: readonly string[] = DEFAULT_ALLOWED_API_KEY_ENV_REFS,
): boolean {
  const trimmed = envRef.trim();
  if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(trimmed)) return false;
  return allowedList.includes(trimmed);
}

export const ProviderCapabilitiesSchema = z.object({
  provider: AgentProviderModeSchema,
  providerDisplayName: z.string().default('Agent Runtime'),
  sandboxEnabled: z.boolean(),
  canManageAgents: z.boolean(),
  canManageModels: z.boolean(),
  canManageSkills: z.boolean(),
  canManageConnectors: z.boolean(),
  canUsePlayground: z.boolean(),
  workbenchReady: z.boolean(),
  supportsActionPublish: z.boolean().default(false),
  supportsRemoteCancel: z.boolean().default(false),
  supportsToolStream: z.boolean().default(false),
  allowedApiKeyEnvRefs: z.array(z.string()).default([...DEFAULT_ALLOWED_API_KEY_ENV_REFS]),
});
export type ProviderCapabilitiesDto = z.infer<typeof ProviderCapabilitiesSchema>;

export function buildProviderCapabilities(
  provider: AgentProviderMode,
  allowedApiKeyEnvRefs: readonly string[] = DEFAULT_ALLOWED_API_KEY_ENV_REFS,
  options?: { workbenchReady?: boolean },
): ProviderCapabilitiesDto {
  const isSandbox = provider === 'sandbox';
  return {
    provider,
    providerDisplayName: isSandbox ? 'Agent Sandbox' : 'Workbench',
    sandboxEnabled: isSandbox,
    canManageAgents: isSandbox,
    canManageModels: isSandbox,
    canManageSkills: isSandbox,
    canManageConnectors: isSandbox,
    canUsePlayground: isSandbox,
    workbenchReady: isSandbox ? false : Boolean(options?.workbenchReady),
    supportsActionPublish: !isSandbox,
    supportsRemoteCancel: isSandbox,
    supportsToolStream: isSandbox,
    allowedApiKeyEnvRefs: [...allowedApiKeyEnvRefs],
  };
}

/** 资产归属：system = 官方内置能力（可按需安装），user = 用户创建资产 */
export const AssetKindSchema = z.enum(['system', 'user']);
export type AssetKind = z.infer<typeof AssetKindSchema>;

/**
 * 1. ModelConfig：可复用的模型配置（仅保存受允许的环境变量引用名，不存明文密钥）
 */
export const SandboxModelConfigSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/),
  name: z.string().trim().min(1).max(120),
  provider: z.enum(['deepseek', 'openai-compatible']).default('deepseek'),
  baseUrl: z.string().trim().url().max(512),
  model: z.string().trim().min(1).max(120).default(SANDBOX_DEFAULT_MODEL_NAME),
  apiKeyEnvRef: z.string().trim().min(3).max(64).default('DEEPSEEK_API_KEY'),
  temperature: z.number().min(0).max(2).default(0.3),
  maxTokens: z.number().int().min(64).max(32768).nullable().default(null),
  isDefault: z.boolean().default(false),
  assetKind: AssetKindSchema.default('user'),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SandboxModelConfigDto = z.infer<typeof SandboxModelConfigSchema>;

export interface SandboxModelConfigViewDto extends SandboxModelConfigDto {
  /** 仅返回服务端该环境变量是否已配置（布尔值），绝不返回任何密钥值或前缀 */
  apiKeyConfigured: boolean;
}

export const CreateSandboxModelSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/).optional(),
  name: z.string().trim().min(1).max(120),
  provider: z.enum(['deepseek', 'openai-compatible']).default('deepseek'),
  baseUrl: z.string().trim().url().max(512).default('https://api.deepseek.com'),
  model: z.string().trim().min(1).max(120).default(SANDBOX_DEFAULT_MODEL_NAME),
  apiKeyEnvRef: z.string().trim().min(3).max(64).default('DEEPSEEK_API_KEY'),
  temperature: z.number().min(0).max(2).default(0.3),
  maxTokens: z.number().int().min(64).max(32768).nullable().optional(),
  isDefault: z.boolean().optional(),
  assetKind: AssetKindSchema.default('user'),
});
export type CreateSandboxModelRequest = z.infer<typeof CreateSandboxModelSchema>;

export const UpdateSandboxModelSchema = CreateSandboxModelSchema.omit({ id: true }).partial();
export type UpdateSandboxModelRequest = z.infer<typeof UpdateSandboxModelSchema>;

/**
 * 2. Skill：轻量 Markdown 规范内容，真实加载至推理上下文
 */
export const SandboxSkillSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/),
  name: z.string().trim().min(1).max(120),
  version: z.string().trim().min(1).max(32).default('v1'),
  description: z.string().trim().max(500).default(''),
  content: z.string().trim().min(1).max(20000),
  assetKind: AssetKindSchema.default('user'),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SandboxSkillDto = z.infer<typeof SandboxSkillSchema>;

export const CreateSandboxSkillSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/).optional(),
  name: z.string().trim().min(1).max(120),
  version: z.string().trim().min(1).max(32).default('v1'),
  description: z.string().trim().max(500).default(''),
  content: z.string().trim().min(1).max(20000),
  assetKind: AssetKindSchema.default('user'),
});
export type CreateSandboxSkillRequest = z.infer<typeof CreateSandboxSkillSchema>;

export const UpdateSandboxSkillSchema = CreateSandboxSkillSchema.omit({ id: true }).partial();
export type UpdateSandboxSkillRequest = z.infer<typeof UpdateSandboxSkillSchema>;

/**
 * 3. Connector & Tool：Connector 负责发现与暴露只读工具目录，不重复维护两套 Tool 定义
 */
export const SandboxToolDefinitionSchema = z.object({
  name: z.string().trim().min(1).max(128),
  connectorId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(1000),
  sideEffectLevel: z.enum(['read', 'write', 'approval']).default('read'),
  inputSchema: z.record(z.unknown()),
});
export type SandboxToolDefinitionDto = z.infer<typeof SandboxToolDefinitionSchema>;

export const SandboxConnectorSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  type: z.literal('mcp'),
  transport: z.enum(['stdio', 'streamable-http']).default('stdio'),
  status: z.enum(['connected', 'disconnected']),
  description: z.string().trim().max(1000),
  authMode: z.string().trim().max(120).default('internal-isolated'),
  source: z.enum(['system', 'user']).default('system'),
  tools: z.array(SandboxToolDefinitionSchema),
});
export type SandboxConnectorDto = z.infer<typeof SandboxConnectorSchema>;

/**
 * 用户自定义 MCP Connector 创建/更新契约（system connector 由代码注册表提供，只读）。
 * env/headers 支持 ${ENV_VAR} 引用服务端环境变量，绝不落库明文密钥。
 */
const SandboxConnectorInputSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/).optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).default(''),
  transport: z.enum(['stdio', 'streamable-http']).default('stdio'),
  command: z.string().trim().max(500).optional(),
  args: z.array(z.string().max(500)).max(20).default([]),
  env: z.record(z.string().max(200)).default({}),
  url: z.string().trim().url().max(1000).optional(),
  headers: z.record(z.string().max(200)).default({}),
});

function validateConnectorTransport(
  value: z.infer<typeof SandboxConnectorInputSchema>,
  ctx: z.RefinementCtx,
): void {
  if (value.transport === 'stdio' && !value.command?.trim()) {
    ctx.addIssue({ code: 'custom', path: ['command'], message: 'stdio 连接必须提供 command' });
  }
  if (value.transport === 'streamable-http' && !value.url?.trim()) {
    ctx.addIssue({ code: 'custom', path: ['url'], message: 'streamable-http 连接必须提供 url' });
  }
}

export const CreateSandboxConnectorSchema = SandboxConnectorInputSchema.superRefine(
  validateConnectorTransport,
);
export type CreateSandboxConnectorRequest = z.infer<typeof CreateSandboxConnectorSchema>;
export const UpdateSandboxConnectorSchema = SandboxConnectorInputSchema.omit({ id: true })
  .partial()
  .superRefine((value, ctx) => {
    if (value.transport === 'stdio' && value.command !== undefined && !value.command.trim()) {
      ctx.addIssue({ code: 'custom', path: ['command'], message: 'stdio 连接必须提供 command' });
    }
    if (value.transport === 'streamable-http' && value.url !== undefined && !value.url.trim()) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'streamable-http 连接必须提供 url' });
    }
  });
export type UpdateSandboxConnectorRequest = z.infer<typeof UpdateSandboxConnectorSchema>;

/**
 * 4. Agent：主 Agent 和专业 Agent 共用同一配置模型（含统一品牌身份与四态生命周期）
 */
export const AgentAvatarSchema = z.object({
  kind: z.enum(['preset', 'image']).default('preset'),
  presetIcon: z.string().max(48).optional(),
  colorTone: z
    .enum(['slate', 'blue', 'indigo', 'cyan', 'emerald', 'amber', 'violet', 'rose'])
    .optional(),
  imageUrl: z.string().max(600_000).optional(),
});
export type AgentAvatarDto = z.infer<typeof AgentAvatarSchema>;

export const SandboxAgentStatusSchema = z.enum(['draft', 'published', 'disabled', 'archived']);
export type SandboxAgentStatus = z.infer<typeof SandboxAgentStatusSchema>;

export const SandboxAgentVersionSchema = z.object({
  version: z.number().int().positive(),
  publishedAt: z.string(),
  publishedBy: z.string().default('admin'),
  note: z.string().max(300).optional(),
  name: z.string(),
  summary: z.string().default(''),
  avatar: AgentAvatarSchema.nullable().default(null),
  modelConfigId: z.string(),
  systemPrompt: z.string(),
  skillIds: z.array(z.string()).default([]),
  connectorIds: z.array(z.string()).default([]),
  allowedToolNames: z.array(z.string()).default([]),
});
export type SandboxAgentVersionDto = z.infer<typeof SandboxAgentVersionSchema>;

export const SandboxAgentConfigSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/),
  name: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(200).default(''),
  description: z.string().trim().max(2000).default(''),
  avatar: AgentAvatarSchema.nullable().default(null),
  category: z.string().trim().max(64).default('专业智能体'),
  tags: z.array(z.string().trim().max(40)).max(12).default([]),
  modelConfigId: z.string().trim().min(1).max(64),
  systemPrompt: z.string().trim().min(1).max(20000),
  skillIds: z.array(z.string().trim().min(1)).max(24).default([]),
  connectorIds: z.array(z.string().trim().min(1)).max(16).default([]),
  allowedToolNames: z.array(z.string().trim().min(1)).max(64).default([]),
  welcomeMessage: z.string().trim().max(1000).default(''),
  suggestedPrompts: z.array(z.string().trim().max(240)).max(6).default([]),
  status: SandboxAgentStatusSchema.default('published'),
  version: z.number().int().positive().default(1),
  publishedVersion: z.number().int().positive().nullable().default(1),
  hasUnpublishedChanges: z.boolean().default(false),
  versions: z.array(SandboxAgentVersionSchema).default([]),
  ownerId: z.string().trim().max(64).default('admin'),
  enabled: z.boolean().default(true),
  isPreset: z.boolean().default(false),
  assetKind: AssetKindSchema.default('user'),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SandboxAgentConfigDto = z.infer<typeof SandboxAgentConfigSchema>;

export const CreateSandboxAgentSchema = z.object({
  id: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/).optional(),
  name: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(200).default(''),
  description: z.string().trim().max(2000).default(''),
  avatar: AgentAvatarSchema.nullable().optional(),
  category: z.string().trim().max(64).default('专业智能体'),
  tags: z.array(z.string().trim().max(40)).max(12).default([]),
  modelConfigId: z.string().trim().min(1).max(64),
  systemPrompt: z.string().trim().min(1).max(20000),
  skillIds: z.array(z.string().trim().min(1)).max(24).default([]),
  connectorIds: z.array(z.string().trim().min(1)).max(16).default([]),
  allowedToolNames: z.array(z.string().trim().min(1)).max(64).default([]),
  welcomeMessage: z.string().trim().max(1000).default(''),
  suggestedPrompts: z.array(z.string().trim().max(240)).max(6).default([]),
  status: SandboxAgentStatusSchema.default('draft'),
  enabled: z.boolean().default(true),
  assetKind: AssetKindSchema.default('user'),
});
export type CreateSandboxAgentRequest = z.infer<typeof CreateSandboxAgentSchema>;

export const UpdateSandboxAgentSchema = CreateSandboxAgentSchema.omit({ id: true }).partial();
export type UpdateSandboxAgentRequest = z.infer<typeof UpdateSandboxAgentSchema>;

/**
 * 5. 持久化文档 Schema（显式版本兼容）
 */
export const SANDBOX_CONFIG_SCHEMA_VERSION = 1 as const;

export const SandboxConfigDocumentSchema = z.object({
  schemaVersion: z.literal(SANDBOX_CONFIG_SCHEMA_VERSION),
  updatedAt: z.string(),
  models: z.array(SandboxModelConfigSchema),
  skills: z.array(SandboxSkillSchema),
  agents: z.array(SandboxAgentConfigSchema),
});
export type SandboxConfigDocument = z.infer<typeof SandboxConfigDocumentSchema>;

/**
 * 配置版本兼容校验与迁移入口：确保旧版 JSON 或缺省字段平滑升级，不损坏配置。
 */
export function parseAndMigrateSandboxConfig(raw: unknown): SandboxConfigDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid sandbox config payload: expected JSON object');
  }
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
  if (version > SANDBOX_CONFIG_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported sandbox config schemaVersion=${version} (max supported=${SANDBOX_CONFIG_SCHEMA_VERSION})`,
    );
  }
  const normalized = {
    schemaVersion: SANDBOX_CONFIG_SCHEMA_VERSION,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    models: Array.isArray(obj.models) ? obj.models : [],
    skills: Array.isArray(obj.skills) ? obj.skills : [],
    agents: Array.isArray(obj.agents) ? obj.agents : [],
  };
  return SandboxConfigDocumentSchema.parse(normalized);
}

/**
 * 6. 执行配置快照（Run 级不可变对象，防止中途修改配置影响正在执行的 Run）
 */
export interface SandboxAgentExecutionSnapshot {
  snapshotId: string;
  capturedAt: string;
  agent: SandboxAgentConfigDto;
  modelConfig: SandboxModelConfigDto;
  loadedSkills: SandboxSkillDto[];
  authorizedTools: SandboxToolDefinitionDto[];
  composedInstructions: string;
}

/**
 * 7. Playground 轻量调试会话模型（仅用于单 Agent 调试上下文，不建设独立会话管理系统）
 */
export const PlaygroundToolTraceSchema = z.object({
  callId: z.string(),
  toolName: z.string(),
  connectorId: z.string(),
  args: z.record(z.unknown()),
  status: z.enum(['running', 'completed', 'failed']),
  result: z.unknown().optional(),
  error: z.string().optional(),
  durationMs: z.number().optional(),
});
export type PlaygroundToolTraceDto = z.infer<typeof PlaygroundToolTraceSchema>;

export const PlaygroundMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  status: z.enum(['streaming', 'completed', 'failed', 'cancelled']).default('completed'),
  error: z.string().optional(),
  loadedSkills: z
    .array(z.object({ id: z.string(), name: z.string(), version: z.string() }))
    .default([]),
  toolTraces: z.array(PlaygroundToolTraceSchema).default([]),
  modelUsed: z.string().optional(),
  snapshotId: z.string().optional(),
  createdAt: z.string(),
});
export type PlaygroundMessageDto = z.infer<typeof PlaygroundMessageSchema>;

export const PlaygroundSessionSchema = z.object({
  id: z.string(),
  agentId: z.string(),
  agentName: z.string(),
  runId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messages: z.array(PlaygroundMessageSchema),
});
export type PlaygroundSessionDto = z.infer<typeof PlaygroundSessionSchema>;

export const PlaygroundStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('playground.message_created'),
    sessionId: z.string(),
    message: PlaygroundMessageSchema,
  }),
  z.object({
    type: z.literal('playground.delta'),
    sessionId: z.string(),
    messageId: z.string(),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('playground.tool_trace'),
    sessionId: z.string(),
    messageId: z.string(),
    trace: PlaygroundToolTraceSchema,
  }),
  z.object({
    type: z.literal('playground.message_completed'),
    sessionId: z.string(),
    message: PlaygroundMessageSchema,
  }),
]);
export type PlaygroundStreamEvent = z.infer<typeof PlaygroundStreamEventSchema>;
