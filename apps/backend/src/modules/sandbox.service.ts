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
import { NativeCapabilityAssembler } from '../runtime/agent/native/capability-assembler.js';
import { NativeMcpConnectorRegistry } from '../runtime/agent/native/mcp-connector.registry.js';
import { NativeModelAdapter } from '../runtime/agent/native/model-adapter.js';
import type { MCPServer } from '@openai/agents-core';
import { STUDIO_DB } from './studio.tokens.js';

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
      const normalized = raw as unknown as SandboxAgentConfigDto;
      return { ...normalized, assetKind: normalized.assetKind === 'system' ? 'system' : 'user' };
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
    modelConfigId: row.modelId ?? '',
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
    assetKind: 'user',
    createdAt: now,
    updatedAt: now,
  };
}

@Injectable()
export class SandboxService {
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    @Optional() private readonly modelAdapter: NativeModelAdapter = new NativeModelAdapter(),
    @Optional() private readonly agentFactory: NativeAgentFactory = new NativeAgentFactory(),
    @Optional()
    private readonly connectorRegistry: NativeMcpConnectorRegistry = new NativeMcpConnectorRegistry(),
    @Optional()
    private readonly capabilityAssembler: NativeCapabilityAssembler = new NativeCapabilityAssembler(),
  ) {}

  getAllowedEnvRefs(): string[] {
    return [...DEFAULT_ALLOWED_API_KEY_ENV_REFS];
  }

  async listModels(): Promise<{
    models: SandboxModelConfigViewDto[];
    allowedApiKeyEnvRefs: string[];
  }> {
    const rows = await this.db.select().from(sandboxModels);
    return {
      models: rows.map((r) => toModelView(r.dataJson)),
      allowedApiKeyEnvRefs: this.getAllowedEnvRefs(),
    };
  }

  async createModel(raw: unknown): Promise<SandboxModelConfigViewDto> {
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
      assetKind: parsed.data.assetKind,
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
      // 资产归属由创建时确定，更新配置不得改变 System/User 归属
      assetKind: row.dataJson.assetKind ?? 'user',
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
    const [row] = await this.db
      .select()
      .from(sandboxModels)
      .where(eq(sandboxModels.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`模型配置 ${id} 不存在`);
    }
    if (row.dataJson.assetKind === 'system') {
      throw new ConflictException('系统内置模型资产不可删除');
    }
    const agents = await this.listAgents();
    if (agents.some((a) => a.modelConfigId === id)) {
      throw new ConflictException(`模型配置「${row.dataJson.name}」仍被 Agent 引用，无法删除`);
    }
    await this.db.delete(sandboxModels).where(eq(sandboxModels.id, id));
    return { ok: true, deletedId: id };
  }

  async listSkills(): Promise<SandboxSkillDto[]> {
    const rows = await this.db.select().from(sandboxSkills);
    return rows.map((r) => r.dataJson);
  }

  async createSkill(raw: unknown): Promise<SandboxSkillDto> {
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
      assetKind: parsed.data.assetKind,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.insert(sandboxSkills).values({ id, dataJson: skill, updatedAt: new Date() });
    return skill;
  }

  async updateSkill(id: string, raw: unknown): Promise<SandboxSkillDto> {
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
      assetKind: row.dataJson.assetKind ?? 'user',
      updatedAt: new Date().toISOString(),
    };
    await this.db
      .update(sandboxSkills)
      .set({ dataJson: updated, updatedAt: new Date() })
      .where(eq(sandboxSkills.id, id));
    return updated;
  }

  async deleteSkill(id: string): Promise<{ ok: true; deletedId: string }> {
    const [row] = await this.db
      .select()
      .from(sandboxSkills)
      .where(eq(sandboxSkills.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Skill ${id} 不存在`);
    }
    if (row.dataJson.assetKind === 'system') {
      throw new ConflictException('系统内置 Skill 为只读资产，不可删除');
    }
    const agents = await this.listAgents();
    if (agents.some((a) => a.skillIds.includes(id))) {
      throw new ConflictException(`Skill「${row.dataJson.name}」仍被 Agent 引用，无法删除`);
    }
    await this.db.delete(sandboxSkills).where(eq(sandboxSkills.id, id));
    return { ok: true, deletedId: id };
  }

  async listConnectors(): Promise<SandboxConnectorDto[]> {
    return this.connectorRegistry.listConnectors();
  }

  async createConnector(raw: unknown): Promise<SandboxConnectorDto> {
    return this.connectorRegistry.createUserConnector(raw);
  }

  async updateConnector(id: string, raw: unknown): Promise<SandboxConnectorDto> {
    return this.connectorRegistry.updateUserConnector(id, raw);
  }

  async deleteConnector(id: string): Promise<{ ok: true; deletedId: string }> {
    return this.connectorRegistry.deleteUserConnector(id);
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
      assetKind: parsed.data.assetKind,
      createdAt: now,
      updatedAt: now,
    };
    await this.saveAgentToRegistry(agent);
    return agent;
  }

  async updateAgent(id: string, raw: unknown): Promise<SandboxAgentConfigDto> {
    const existing = await this.getAgent(id);
    const parsed = UpdateSandboxAgentSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const updated: SandboxAgentConfigDto = {
      ...existing,
      ...parsed.data,
      avatar: parsed.data.avatar !== undefined ? (parsed.data.avatar ?? null) : existing.avatar,
      // 资产归属由创建时确定，更新配置不得改变 System/User 归属
      assetKind: existing.assetKind ?? 'user',
      hasUnpublishedChanges: true,
      updatedAt: new Date().toISOString(),
    };
    await this.saveAgentToRegistry(updated);
    return updated;
  }

  async publishAgent(id: string, rawBody?: unknown): Promise<SandboxAgentConfigDto> {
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
    if (existing.isPreset || existing.assetKind === 'system') {
      throw new ConflictException('系统内置 Agent 为只读资产，不可删除');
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

      const workspaceDir = this.connectorRegistry.resolveWorkspaceDir('playground', sessionId);
      const hasTools = agentConfig.connectorIds.length > 0 && agentConfig.allowedToolNames.length > 0;
      const toolSection = hasTools
        ? `\n\n【工具与工作区】\n你可以调用已授权的 MCP 工具读取/写入当前会话隔离工作区（${workspaceDir}）。生成文件请写入 outputs/ 目录，所有工具调用都会真实执行并记录轨迹。`
        : '';

      const historyItems: AgentInputItem[] = nextMessages
        .filter((m) => m.id !== assistantMsg.id)
        .map((m) => (m.role === 'assistant' ? assistant(m.content) : user(m.content)));

      const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
      const servers = await this.connectorRegistry.createServersForAgent({
        connectorIds: agentConfig.connectorIds,
        allowedToolNames: agentConfig.allowedToolNames,
        workspaceDir,
        context: {
          STUDIO_AGENT_ID: agentConfig.id,
          STUDIO_SESSION_ID: sessionId,
          STUDIO_RUN_ID: session.runId || sessionId,
        },
        onToolTrace: (trace) => {
          assistantMsg.toolTraces.push(trace);
        },
      });

      const runOnce = async (connectedServers: readonly MCPServer[]) => {
        const sdkAgent = this.agentFactory.createAgent({
          name: agentConfig.name,
          instructions: `${agentConfig.systemPrompt}${skillSection}${toolSection}`,
          model: resolved.model,
          modelSettings: resolved.modelSettings,
          ...(connectedServers.length > 0 ? { mcpServers: [...connectedServers] } : {}),
        });
        const stream = await runner.run(sdkAgent, historyItems, {
          stream: true,
          maxTurns: 8,
          signal: controller.signal,
        });
        await stream.completed;
        const finalOutput = typeof stream.finalOutput === 'string' ? stream.finalOutput.trim() : '';
        assistantMsg.content = finalOutput || '已处理完毕。';
        assistantMsg.status = 'completed';
      };

      if (servers.length > 0) {
        await this.capabilityAssembler.withConnectedMcpServers(servers, runOnce);
      } else {
        await runOnce([]);
      }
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
