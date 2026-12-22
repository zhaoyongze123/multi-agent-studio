import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { assistant, Runner, user, type AgentInputItem } from '@openai/agents-core';
import {
  CreateSandboxAgentSchema,
  CreateSandboxModelSchema,
  CreateSandboxSkillSchema,
  DEFAULT_ALLOWED_API_KEY_ENV_REFS,
  isAllowedApiKeyEnvRef,
  SANDBOX_DEFAULT_MODEL_NAME,
  UpdateSandboxAgentSchema,
  UpdateSandboxModelSchema,
  UpdateSandboxSkillSchema,
  type PlaygroundMessageDto,
  type PlaygroundSessionDto,
  type SandboxAgentConfigDto,
  type SandboxConnectorDto,
  type SandboxModelConfigDto,
  type SandboxModelConfigViewDto,
  type SandboxSkillDto,
} from '@studio/agent-protocol';
import { eq } from 'drizzle-orm';
import { validateSafeModelBaseUrl } from '../common/url-security.js';
import type { StudioDb } from '../db/client.js';
import {
  agentRegistry,
  sandboxModels,
  sandboxPlaygroundSessions,
  sandboxSkills,
} from '../db/schema.js';
import { NativeAgentFactory } from '../runtime/agent/native/agent-factory.js';
import { NativeModelAdapter } from '../runtime/agent/native/model-adapter.js';
import { STUDIO_DB } from './studio.tokens.js';

export const BUILTIN_SANDBOX_CONNECTORS: SandboxConnectorDto[] = [
  {
    id: 'conn_outbound_business',
    name: '出库与审批业务系统（隔离模拟）',
    type: 'builtin-mock',
    status: 'connected',
    description:
      '封装现有隔离模拟业务台账与幂等审批系统，按 Run/Session 隔离数据，不访问真实客户生产库。',
    authMode: 'internal-isolated',
    tools: [
      {
        name: 'query_outbound_batch',
        connectorId: 'conn_outbound_business',
        title: '查询出库批次台账',
        description: '读取当前执行上下文中指定批次的实发、开票与单价明细。',
        sideEffectLevel: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号，例如 BATCH-2026-001' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'calculate_discrepancy',
        connectorId: 'conn_outbound_business',
        title: '核算批次差异率',
        description: '汇总实发总量、开票总量与金额，计算差异率并按 2% 规则判定是否通过。',
        sideEffectLevel: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'check_outbound_policy',
        connectorId: 'conn_outbound_business',
        title: '合规风控规则核验',
        description: '按企业风控规则核验批次差异率与异常 SKU 明细，输出风险等级与核验意见。',
        sideEffectLevel: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'sync_outbound_batch',
        connectorId: 'conn_outbound_business',
        title: '同步修正异常台账',
        description: '发现超标差异后触发模拟台账同步维护并生成新数据版本。',
        sideEffectLevel: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '待同步维护的出库批次号' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'submit_approval_order',
        connectorId: 'conn_outbound_business',
        title: '幂等提交审批单',
        description: '基于核验通过的批次结果按幂等键发起正式审批单。',
        sideEffectLevel: 'approval',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号' },
            summary: { type: 'string', description: '审批摘要说明' },
          },
          required: ['batchId', 'summary'],
        },
      },
      {
        name: 'generate_report',
        connectorId: 'conn_outbound_business',
        title: '生成 Markdown 核验报告',
        description: '将本次分析或复核结论生成标准 Markdown 交付产物。',
        sideEffectLevel: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: '报告正文内容' },
          },
          required: ['summary'],
        },
      },
    ],
  },
  {
    id: 'conn_mcp_reserved',
    name: '外部 MCP Server 连接器（预留扩展）',
    type: 'mcp-reserved',
    status: 'reserved',
    description:
      '已按 MCP 工具 Schema 契约对齐，后续有真实外部 MCP Server 时可直接接入官方 MCP SDK，当前无模拟假实现。',
    authMode: 'mcp-stdio-or-sse',
    tools: [],
  },
];

function toModelView(model: SandboxModelConfigDto): SandboxModelConfigViewDto {
  const secret = process.env[model.apiKeyEnvRef]?.trim();
  return {
    ...model,
    apiKeyConfigured: Boolean(secret),
  };
}

function parseSandboxAgentRow(
  row: typeof agentRegistry.$inferSelect,
): SandboxAgentConfigDto | null {
  if (row.sandboxConfigJson && typeof row.sandboxConfigJson === 'object') {
    const raw = row.sandboxConfigJson as Record<string, unknown>;
    if (typeof raw.id === 'string' && typeof raw.name === 'string') {
      return raw as unknown as SandboxAgentConfigDto;
    }
  }
  if (row.provider !== 'native') {
    return null;
  }
  const now = row.updatedAt.toISOString();
  const status =
    row.status === 'draft' ||
    row.status === 'published' ||
    row.status === 'disabled' ||
    row.status === 'archived'
      ? row.status
      : 'published';
  return {
    id: row.agentId,
    name: row.name,
    summary: '',
    description: row.description,
    avatar: { kind: 'preset', presetIcon: 'bot', colorTone: 'blue' },
    category: '专业智能体',
    tags: [],
    modelConfigId: row.modelId ?? 'model_deepseek_flash',
    systemPrompt: row.systemPrompt ?? `你是「${row.name}」。`,
    skillIds: Array.isArray(row.skillsJson) ? row.skillsJson : [],
    connectorIds: [],
    allowedToolNames: [],
    welcomeMessage: '',
    suggestedPrompts: [],
    status,
    version: row.version ?? 1,
    publishedVersion: status === 'published' ? (row.version ?? 1) : null,
    hasUnpublishedChanges: false,
    versions: [],
    ownerId: 'admin',
    enabled: status === 'published',
    isPreset: false,
    createdAt: now,
    updatedAt: now,
  };
}

@Injectable()
export class SandboxService {
  private readonly activeControllers = new Map<string, AbortController>();
  private defaultsSeeded = false;

  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    @Optional() private readonly modelAdapter: NativeModelAdapter = new NativeModelAdapter(),
    @Optional() private readonly agentFactory: NativeAgentFactory = new NativeAgentFactory(),
  ) {}

  private async ensureDefaultsSeeded(): Promise<void> {
    if (this.defaultsSeeded) return;
    const existingModels = await this.db.select({ id: sandboxModels.id }).from(sandboxModels).limit(1);
    if (existingModels.length === 0) {
      const now = new Date().toISOString();
      const defaultBaseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').trim();
      const defaultModelName = (process.env.DEEPSEEK_MODEL || SANDBOX_DEFAULT_MODEL_NAME).trim();
      const seedModels: SandboxModelConfigDto[] = [
        {
          id: 'model_deepseek_flash',
          name: 'DeepSeek Flash（默认测试模型）',
          provider: 'deepseek',
          baseUrl: defaultBaseUrl,
          model: defaultModelName || SANDBOX_DEFAULT_MODEL_NAME,
          apiKeyEnvRef: 'DEEPSEEK_API_KEY',
          temperature: 0.3,
          maxTokens: null,
          isDefault: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'model_deepseek_chat',
          name: 'DeepSeek Chat（通用对话）',
          provider: 'deepseek',
          baseUrl: defaultBaseUrl,
          model: 'deepseek-chat',
          apiKeyEnvRef: 'DEEPSEEK_API_KEY',
          temperature: 0.2,
          maxTokens: null,
          isDefault: false,
          createdAt: now,
          updatedAt: now,
        },
      ];
      for (const m of seedModels) {
        await this.db
          .insert(sandboxModels)
          .values({ id: m.id, dataJson: m, updatedAt: new Date() })
          .onConflictDoNothing();
      }
    }

    const existingSkills = await this.db.select({ id: sandboxSkills.id }).from(sandboxSkills).limit(1);
    if (existingSkills.length === 0) {
      const now = new Date().toISOString();
      const seedSkills: SandboxSkillDto[] = [
        {
          id: 'skill_outbound_calc',
          name: '出库核算业务规范',
          version: 'v1',
          description: '定义出库实发/开票差异率口径与异常 SKU 披露要求',
          content: [
            '1. **差异率口径**：`差异率 = |实发总数量 - 开票总数量| / 实发总数量 × 100%`。',
            '2. **通过阈值**：差异率 `<= 2%` 且不存在异常明细行时，方可判定通过。',
            '3. **数据真实性**：严禁编造任何批次号、数量或金额，必须先调用已授权工具拉取真实台账数据。',
            '4. **异常披露**：发现异常 SKU 时必须列明 SKU 编码、实发数、开票数与差额。',
          ].join('\n'),
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'skill_risk_compliance',
          name: '企业风控合规核验规范',
          version: 'v1',
          description: '独立核验批次合规性与审批摘要格式规范',
          content: [
            '1. 必须核验差异率、异常 SKU 与原始台账一致。',
            '2. 若存在超标差异，必须明确驳回并说明原因，不得放行审批。',
          ].join('\n'),
          createdAt: now,
          updatedAt: now,
        },
      ];
      for (const s of seedSkills) {
        await this.db
          .insert(sandboxSkills)
          .values({ id: s.id, dataJson: s, updatedAt: new Date() })
          .onConflictDoNothing();
      }
    }
    this.defaultsSeeded = true;
  }

  getAllowedEnvRefs(): string[] {
    return [...DEFAULT_ALLOWED_API_KEY_ENV_REFS];
  }

  async listModels(): Promise<{
    models: SandboxModelConfigViewDto[];
    allowedApiKeyEnvRefs: string[];
  }> {
    await this.ensureDefaultsSeeded();
    const rows = await this.db.select().from(sandboxModels);
    return {
      models: rows.map((r) => toModelView(r.dataJson)),
      allowedApiKeyEnvRefs: this.getAllowedEnvRefs(),
    };
  }

  async createModel(raw: unknown): Promise<SandboxModelConfigViewDto> {
    await this.ensureDefaultsSeeded();
    const parsed = CreateSandboxModelSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const safeBaseUrl = await validateSafeModelBaseUrl(parsed.data.baseUrl);
    if (!isAllowedApiKeyEnvRef(parsed.data.apiKeyEnvRef)) {
      throw new BadRequestException(
        `apiKeyEnvRef 必须在服务端白名单内：${DEFAULT_ALLOWED_API_KEY_ENV_REFS.join(', ')}`,
      );
    }
    const id = parsed.data.id?.trim() || `model_${crypto.randomUUID().slice(0, 8)}`;
    const existing = await this.db
      .select({ id: sandboxModels.id })
      .from(sandboxModels)
      .where(eq(sandboxModels.id, id))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictException(`模型配置 ID「${id}」已存在`);
    }
    const now = new Date().toISOString();
    const model: SandboxModelConfigDto = {
      id,
      name: parsed.data.name,
      provider: parsed.data.provider,
      baseUrl: safeBaseUrl,
      model: parsed.data.model,
      apiKeyEnvRef: parsed.data.apiKeyEnvRef,
      temperature: parsed.data.temperature,
      maxTokens: parsed.data.maxTokens ?? null,
      isDefault: parsed.data.isDefault ?? false,
      createdAt: now,
      updatedAt: now,
    };
    if (model.isDefault) {
      await this.clearDefaultModels();
    }
    await this.db.insert(sandboxModels).values({
      id,
      dataJson: model,
      updatedAt: new Date(),
    });
    return toModelView(model);
  }

  private async clearDefaultModels(): Promise<void> {
    const rows = await this.db.select().from(sandboxModels);
    for (const row of rows) {
      if (row.dataJson.isDefault) {
        await this.db
          .update(sandboxModels)
          .set({
            dataJson: { ...row.dataJson, isDefault: false, updatedAt: new Date().toISOString() },
            updatedAt: new Date(),
          })
          .where(eq(sandboxModels.id, row.id));
      }
    }
  }

  async updateModel(id: string, raw: unknown): Promise<SandboxModelConfigViewDto> {
    await this.ensureDefaultsSeeded();
    const [row] = await this.db
      .select()
      .from(sandboxModels)
      .where(eq(sandboxModels.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`模型配置 ${id} 不存在`);
    }
    const parsed = UpdateSandboxModelSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const nextBaseUrl =
      parsed.data.baseUrl !== undefined
        ? await validateSafeModelBaseUrl(parsed.data.baseUrl)
        : row.dataJson.baseUrl;
    if (parsed.data.apiKeyEnvRef !== undefined && !isAllowedApiKeyEnvRef(parsed.data.apiKeyEnvRef)) {
      throw new BadRequestException(
        `apiKeyEnvRef 必须在服务端白名单内：${DEFAULT_ALLOWED_API_KEY_ENV_REFS.join(', ')}`,
      );
    }
    if (parsed.data.isDefault === true) {
      await this.clearDefaultModels();
    }
    const updated: SandboxModelConfigDto = {
      ...row.dataJson,
      ...parsed.data,
      baseUrl: nextBaseUrl,
      updatedAt: new Date().toISOString(),
    };
    await this.db
      .update(sandboxModels)
      .set({ dataJson: updated, updatedAt: new Date() })
      .where(eq(sandboxModels.id, id));
    return toModelView(updated);
  }

  async deleteModel(id: string): Promise<{ ok: true; deletedId: string }> {
    await this.ensureDefaultsSeeded();
    const [row] = await this.db
      .select()
      .from(sandboxModels)
      .where(eq(sandboxModels.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`模型配置 ${id} 不存在`);
    }
    const agents = await this.listAgents();
    if (agents.some((a) => a.modelConfigId === id)) {
      throw new ConflictException(`模型配置「${row.dataJson.name}」仍被 Agent 引用，无法删除`);
    }
    await this.db.delete(sandboxModels).where(eq(sandboxModels.id, id));
    return { ok: true, deletedId: id };
  }

  async listSkills(): Promise<SandboxSkillDto[]> {
    await this.ensureDefaultsSeeded();
    const rows = await this.db.select().from(sandboxSkills);
    return rows.map((r) => r.dataJson);
  }

  async createSkill(raw: unknown): Promise<SandboxSkillDto> {
    await this.ensureDefaultsSeeded();
    const parsed = CreateSandboxSkillSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const id = parsed.data.id?.trim() || `skill_${crypto.randomUUID().slice(0, 8)}`;
    const existing = await this.db
      .select({ id: sandboxSkills.id })
      .from(sandboxSkills)
      .where(eq(sandboxSkills.id, id))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictException(`Skill ID「${id}」已存在`);
    }
    const now = new Date().toISOString();
    const skill: SandboxSkillDto = {
      id,
      name: parsed.data.name,
      version: parsed.data.version,
      description: parsed.data.description,
      content: parsed.data.content,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.insert(sandboxSkills).values({ id, dataJson: skill, updatedAt: new Date() });
    return skill;
  }

  async updateSkill(id: string, raw: unknown): Promise<SandboxSkillDto> {
    await this.ensureDefaultsSeeded();
    const [row] = await this.db
      .select()
      .from(sandboxSkills)
      .where(eq(sandboxSkills.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Skill ${id} 不存在`);
    }
    const parsed = UpdateSandboxSkillSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const updated: SandboxSkillDto = {
      ...row.dataJson,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    await this.db
      .update(sandboxSkills)
      .set({ dataJson: updated, updatedAt: new Date() })
      .where(eq(sandboxSkills.id, id));
    return updated;
  }

  async deleteSkill(id: string): Promise<{ ok: true; deletedId: string }> {
    await this.ensureDefaultsSeeded();
    const [row] = await this.db
      .select()
      .from(sandboxSkills)
      .where(eq(sandboxSkills.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Skill ${id} 不存在`);
    }
    const agents = await this.listAgents();
    if (agents.some((a) => a.skillIds.includes(id))) {
      throw new ConflictException(`Skill「${row.dataJson.name}」仍被 Agent 引用，无法删除`);
    }
    await this.db.delete(sandboxSkills).where(eq(sandboxSkills.id, id));
    return { ok: true, deletedId: id };
  }

  listConnectors(): SandboxConnectorDto[] {
    return BUILTIN_SANDBOX_CONNECTORS;
  }

  async listAgents(): Promise<SandboxAgentConfigDto[]> {
    const rows = await this.db.select().from(agentRegistry);
    const result: SandboxAgentConfigDto[] = [];
    for (const row of rows) {
      const parsed = parseSandboxAgentRow(row);
      if (parsed) result.push(parsed);
    }
    return result;
  }

  async getAgent(id: string): Promise<SandboxAgentConfigDto> {
    const [row] = await this.db
      .select()
      .from(agentRegistry)
      .where(eq(agentRegistry.agentId, id))
      .limit(1);
    const parsed = row ? parseSandboxAgentRow(row) : null;
    if (!parsed) {
      throw new NotFoundException(`Agent ${id} 不存在`);
    }
    return parsed;
  }

  private async saveAgentToRegistry(agent: SandboxAgentConfigDto): Promise<void> {
    const skills = await this.listSkills();
    const skillNames = agent.skillIds
      .map((sid) => skills.find((s) => s.id === sid))
      .filter((s): s is SandboxSkillDto => Boolean(s))
      .map((s) => `${s.name}(${s.version})`);

    await this.db
      .insert(agentRegistry)
      .values({
        agentId: agent.id,
        name: agent.name,
        description: agent.description,
        source: 'native',
        provider: 'native',
        modelId: agent.modelConfigId,
        systemPrompt: agent.systemPrompt,
        sandboxConfigJson: agent as unknown as Record<string, unknown>,
        skillsJson: agent.skillIds,
        status: agent.status,
        version: agent.version,
        capabilities: [...skillNames, ...agent.allowedToolNames],
        endpointUrl: null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: agentRegistry.agentId,
        set: {
          name: agent.name,
          description: agent.description,
          source: 'native',
          provider: 'native',
          modelId: agent.modelConfigId,
          systemPrompt: agent.systemPrompt,
          sandboxConfigJson: agent as unknown as Record<string, unknown>,
          skillsJson: agent.skillIds,
          status: agent.status,
          version: agent.version,
          capabilities: [...skillNames, ...agent.allowedToolNames],
          updatedAt: new Date(),
        },
      });
  }

  async createAgent(raw: unknown): Promise<SandboxAgentConfigDto> {
    await this.ensureDefaultsSeeded();
    const parsed = CreateSandboxAgentSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const id = parsed.data.id?.trim() || `agent_${crypto.randomUUID().slice(0, 8)}`;
    const [existing] = await this.db
      .select({ agentId: agentRegistry.agentId })
      .from(agentRegistry)
      .where(eq(agentRegistry.agentId, id))
      .limit(1);
    if (existing) {
      throw new ConflictException(`Agent ID「${id}」已存在`);
    }
    const now = new Date().toISOString();
    const agent: SandboxAgentConfigDto = {
      id,
      name: parsed.data.name,
      summary: parsed.data.summary,
      description: parsed.data.description,
      avatar: parsed.data.avatar ?? null,
      category: parsed.data.category,
      tags: parsed.data.tags,
      modelConfigId: parsed.data.modelConfigId,
      systemPrompt: parsed.data.systemPrompt,
      skillIds: parsed.data.skillIds,
      connectorIds: parsed.data.connectorIds,
      allowedToolNames: parsed.data.allowedToolNames,
      welcomeMessage: parsed.data.welcomeMessage,
      suggestedPrompts: parsed.data.suggestedPrompts,
      status: 'draft',
      version: 1,
      publishedVersion: null,
      hasUnpublishedChanges: true,
      versions: [],
      ownerId: 'admin',
      enabled: false,
      isPreset: false,
      createdAt: now,
      updatedAt: now,
    };
    await this.saveAgentToRegistry(agent);
    return agent;
  }

  async updateAgent(id: string, raw: unknown): Promise<SandboxAgentConfigDto> {
    await this.ensureDefaultsSeeded();
    const existing = await this.getAgent(id);
    const parsed = UpdateSandboxAgentSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const updated: SandboxAgentConfigDto = {
      ...existing,
      ...parsed.data,
      avatar: parsed.data.avatar !== undefined ? (parsed.data.avatar ?? null) : existing.avatar,
      hasUnpublishedChanges: true,
      updatedAt: new Date().toISOString(),
    };
    await this.saveAgentToRegistry(updated);
    return updated;
  }

  async publishAgent(id: string, rawBody?: unknown): Promise<SandboxAgentConfigDto> {
    await this.ensureDefaultsSeeded();
    const existing = await this.getAgent(id);
    if (existing.status === 'archived') {
      throw new BadRequestException('已归档的 Agent 请先恢复后再发布');
    }
    const note =
      rawBody && typeof rawBody === 'object' && typeof (rawBody as { note?: unknown }).note === 'string'
        ? (rawBody as { note: string }).note.trim() || undefined
        : undefined;
    const nextVersion = existing.publishedVersion === null ? 1 : existing.version + 1;
    const now = new Date().toISOString();
    const updated: SandboxAgentConfigDto = {
      ...existing,
      status: 'published',
      enabled: true,
      version: nextVersion,
      publishedVersion: nextVersion,
      hasUnpublishedChanges: false,
      versions: [
        {
          version: nextVersion,
          publishedAt: now,
          publishedBy: existing.ownerId,
          ...(note ? { note } : {}),
          name: existing.name,
          summary: existing.summary,
          avatar: existing.avatar,
          modelConfigId: existing.modelConfigId,
          systemPrompt: existing.systemPrompt,
          skillIds: [...existing.skillIds],
          connectorIds: [...existing.connectorIds],
          allowedToolNames: [...existing.allowedToolNames],
        },
        ...existing.versions,
      ],
      updatedAt: now,
    };
    await this.saveAgentToRegistry(updated);
    return updated;
  }

  async setAgentLifecycle(
    id: string,
    action: 'disable' | 'archive' | 'restore',
  ): Promise<SandboxAgentConfigDto> {
    const existing = await this.getAgent(id);
    const nextStatus =
      action === 'disable' ? 'disabled' : action === 'archive' ? 'archived' : 'published';
    const updated: SandboxAgentConfigDto = {
      ...existing,
      status: nextStatus,
      enabled: nextStatus === 'published',
      updatedAt: new Date().toISOString(),
    };
    await this.saveAgentToRegistry(updated);
    return updated;
  }

  async deleteAgent(id: string): Promise<{ ok: true; deletedId: string }> {
    const existing = await this.getAgent(id);
    if (existing.isPreset) {
      throw new ConflictException('系统预置 Agent 不可删除');
    }
    await this.db.delete(agentRegistry).where(eq(agentRegistry.agentId, id));
    return { ok: true, deletedId: id };
  }

  async listSessions(): Promise<PlaygroundSessionDto[]> {
    const rows = await this.db.select().from(sandboxPlaygroundSessions);
    return rows
      .map((r) => r.dataJson)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createSession(agentId: string): Promise<PlaygroundSessionDto> {
    const agent = await this.getAgent(agentId);
    const now = new Date().toISOString();
    const session: PlaygroundSessionDto = {
      id: `pg_${crypto.randomUUID().slice(0, 12)}`,
      agentId: agent.id,
      agentName: agent.name,
      runId: `pg_run_${crypto.randomUUID().slice(0, 10)}`,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    await this.db.insert(sandboxPlaygroundSessions).values({
      id: session.id,
      agentId: session.agentId,
      dataJson: session,
      updatedAt: new Date(),
    });
    return session;
  }

  async getSession(id: string): Promise<PlaygroundSessionDto> {
    const [row] = await this.db
      .select()
      .from(sandboxPlaygroundSessions)
      .where(eq(sandboxPlaygroundSessions.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Playground session ${id} not found`);
    }
    return row.dataJson;
  }

  async deleteSession(id: string): Promise<{ ok: true; deletedId: string }> {
    this.activeControllers.get(id)?.abort();
    this.activeControllers.delete(id);
    await this.db.delete(sandboxPlaygroundSessions).where(eq(sandboxPlaygroundSessions.id, id));
    return { ok: true, deletedId: id };
  }

  async cancelSession(id: string): Promise<{ ok: true; cancelled: boolean }> {
    const ctrl = this.activeControllers.get(id);
    if (ctrl) {
      ctrl.abort();
      this.activeControllers.delete(id);
      return { ok: true, cancelled: true };
    }
    const [row] = await this.db
      .select()
      .from(sandboxPlaygroundSessions)
      .where(eq(sandboxPlaygroundSessions.id, id))
      .limit(1);
    if (!row) {
      return { ok: true, cancelled: false };
    }
    let changed = false;
    const nextMessages = row.dataJson.messages.map((m) => {
      if (m.role === 'assistant' && m.status === 'streaming') {
        changed = true;
        return {
          ...m,
          status: 'cancelled' as const,
          content: m.content.trim() || '已取消本次生成。',
        };
      }
      return m;
    });
    if (changed) {
      await this.db
        .update(sandboxPlaygroundSessions)
        .set({
          dataJson: { ...row.dataJson, messages: nextMessages, updatedAt: new Date().toISOString() },
          updatedAt: new Date(),
        })
        .where(eq(sandboxPlaygroundSessions.id, id));
    }
    return { ok: true, cancelled: changed };
  }

  async sendPlaygroundMessage(
    sessionId: string,
    rawContent: unknown,
  ): Promise<{
    session: PlaygroundSessionDto;
    userMessage: PlaygroundMessageDto;
    assistantMessage: PlaygroundMessageDto;
  }> {
    await this.ensureDefaultsSeeded();
    const session = await this.getSession(sessionId);
    const content = typeof rawContent === 'string' ? rawContent.trim() : '';
    if (!content) {
      throw new BadRequestException('消息内容不能为空');
    }

    const agentConfig = await this.getAgent(session.agentId);
    const modelRows = await this.db.select().from(sandboxModels);
    const modelConfig =
      modelRows.find((r) => r.id === agentConfig.modelConfigId)?.dataJson ??
      modelRows.find((r) => r.dataJson.isDefault)?.dataJson ??
      modelRows[0]?.dataJson;
    if (!modelConfig) {
      throw new BadRequestException('未找到可用的 Sandbox 模型配置');
    }

    const allSkills = await this.listSkills();
    const loadedSkills = agentConfig.skillIds
      .map((sid) => allSkills.find((s) => s.id === sid))
      .filter((s): s is SandboxSkillDto => Boolean(s));

    const now = new Date().toISOString();
    const userMsg: PlaygroundMessageDto = {
      id: `pg_msg_${crypto.randomUUID().slice(0, 10)}`,
      role: 'user',
      content,
      status: 'completed',
      loadedSkills: [],
      toolTraces: [],
      createdAt: now,
    };
    const assistantMsg: PlaygroundMessageDto = {
      id: `pg_msg_${crypto.randomUUID().slice(0, 10)}`,
      role: 'assistant',
      content: '',
      status: 'streaming',
      loadedSkills: loadedSkills.map((s) => ({
        id: s.id,
        name: s.name,
        version: s.version,
      })),
      toolTraces: [],
      modelUsed: modelConfig.model,
      snapshotId: `snap_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: now,
    };

    const nextMessages = [...session.messages, userMsg, assistantMsg];
    await this.db
      .update(sandboxPlaygroundSessions)
      .set({
        dataJson: { ...session, messages: nextMessages, updatedAt: now },
        updatedAt: new Date(),
      })
      .where(eq(sandboxPlaygroundSessions.id, sessionId));

    const controller = new AbortController();
    this.activeControllers.set(sessionId, controller);

    try {
      const apiKey = process.env[modelConfig.apiKeyEnvRef]?.trim() ?? '';
      if (!apiKey) {
        throw new Error(
          `服务端环境变量 ${modelConfig.apiKeyEnvRef} 未配置，无法调用模型 ${modelConfig.model}`,
        );
      }
      const resolved = this.modelAdapter.resolveModel({
        modelId: modelConfig.model,
        baseUrl: modelConfig.baseUrl,
        apiKey,
        temperature: modelConfig.temperature,
        ...(modelConfig.maxTokens ? { maxTokens: modelConfig.maxTokens } : {}),
      });

      const skillSection =
        loadedSkills.length > 0
          ? `\n\n【已授权业务技能】\n${loadedSkills
              .map((s) => `- ${s.name} (${s.version})：${s.description}\n${s.content}`)
              .join('\n\n')}`
          : '';

      const sdkAgent = this.agentFactory.createAgent({
        name: agentConfig.name,
        instructions: `${agentConfig.systemPrompt}${skillSection}`,
        model: resolved.model,
        modelSettings: resolved.modelSettings,
      });

      const historyItems: AgentInputItem[] = nextMessages
        .filter((m) => m.id !== assistantMsg.id)
        .map((m) => (m.role === 'assistant' ? assistant(m.content) : user(m.content)));

      const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
      const stream = await runner.run(sdkAgent, historyItems, {
        stream: true,
        maxTurns: 6,
        signal: controller.signal,
      });
      await stream.completed;
      const finalOutput = typeof stream.finalOutput === 'string' ? stream.finalOutput.trim() : '';
      assistantMsg.content = finalOutput || '已处理完毕。';
      assistantMsg.status = 'completed';
    } catch (err) {
      if (controller.signal.aborted) {
        assistantMsg.status = 'cancelled';
        assistantMsg.content = assistantMsg.content || '已取消本次生成。';
      } else {
        assistantMsg.status = 'failed';
        assistantMsg.error = err instanceof Error ? err.message : String(err);
      }
    } finally {
      this.activeControllers.delete(sessionId);
      const updatedSession: PlaygroundSessionDto = {
        ...session,
        messages: nextMessages,
        updatedAt: new Date().toISOString(),
      };
      await this.db
        .update(sandboxPlaygroundSessions)
        .set({ dataJson: updatedSession, updatedAt: new Date() })
        .where(eq(sandboxPlaygroundSessions.id, sessionId));
    }

    const latest = await this.getSession(sessionId);
    return {
      session: latest,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
    };
  }
}
