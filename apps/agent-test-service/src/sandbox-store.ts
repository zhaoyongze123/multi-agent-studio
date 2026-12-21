import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  composeAgentInstructionsWithSkills,
  CreateSandboxAgentSchema,
  CreateSandboxModelSchema,
  CreateSandboxSkillSchema,
  DEFAULT_ALLOWED_API_KEY_ENV_REFS,
  isAllowedApiKeyEnvRef,
  parseAndMigrateSandboxConfig,
  SANDBOX_CONFIG_SCHEMA_VERSION,
  SANDBOX_DEFAULT_MODEL_NAME,
  UpdateSandboxAgentSchema,
  UpdateSandboxModelSchema,
  UpdateSandboxSkillSchema,
  type SandboxAgentConfigDto,
  type SandboxAgentExecutionSnapshot,
  type SandboxConfigDocument,
  type SandboxConnectorDto,
  type SandboxModelConfigDto,
  type SandboxModelConfigViewDto,
  type SandboxSkillDto,
  type SandboxToolDefinitionDto,
} from '@studio/agent-protocol';
import { validateSafeModelBaseUrl } from './url-security.js';

export class SandboxStoreError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'SandboxStoreError';
  }
}

export const BUILTIN_SANDBOX_CONNECTORS: SandboxConnectorDto[] = [
  {
    id: 'conn_outbound_business',
    name: '出库与审批业务系统（隔离模拟）',
    type: 'builtin-mock',
    status: 'connected',
    description: '封装现有隔离模拟业务台账与幂等审批系统，按 Run/Session 隔离数据，不访问真实客户生产库。',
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
    description: '已按 MCP 工具 Schema 契约对齐，后续有真实外部 MCP Server 时可直接接入官方 MCP SDK，当前无模拟假实现。',
    authMode: 'mcp-stdio-or-sse',
    tools: [],
  },
];

export function createDefaultSandboxConfig(): SandboxConfigDocument {
  const now = new Date().toISOString();
  const defaultBaseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').trim();
  const defaultModelName = (process.env.DEEPSEEK_MODEL || SANDBOX_DEFAULT_MODEL_NAME).trim();

  return {
    schemaVersion: SANDBOX_CONFIG_SCHEMA_VERSION,
    updatedAt: now,
    models: [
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
    ],
    skills: [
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
        description: '规范风险分级标准、超标拦截动作与人工介入升级条件',
        content: [
          '1. **风险分级**：差异率 `<= 2%` 且无异常行为 `low`；超标或存在未冲红缺口为 `high`。',
          '2. **拦截原则**：高风险批次禁止直接放行审批，需明确指出整改项或触发台账同步重算。',
          '3. **输出结构**：汇报需包含核验结论、风险等级、关键证据指标与下一步可执行建议。',
        ].join('\n'),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'skill_data_maintenance',
        name: '数据整改与审批归档规范',
        version: 'v1',
        description: '规范台账维护同步与幂等审批单提交动作',
        content: [
          '1. **先核验后同步**：确认存在数据版本偏差后再调用 `sync_outbound_batch` 刷新台账版本。',
          '2. **幂等审批**：仅在核验结论通过后调用 `submit_approval_order`，并在回复中附审批单号。',
        ].join('\n'),
        createdAt: now,
        updatedAt: now,
      },
    ],
    agents: [
      {
        id: 'sandbox-outbound-assistant',
        name: '出库核算主对话助手',
        summary: '业务对话入口与智能编排助手',
        description: '面向业务用户的统一对话入口，理解意图、澄清参数并按需调取业务能力或工作流',
        avatar: { kind: 'preset', presetIcon: 'sparkles', colorTone: 'indigo' },
        category: '主对话助手',
        tags: ['对话编排', '意图识别'],
        modelConfigId: 'model_deepseek_flash',
        systemPrompt:
          '你是企业出库核算与经营协作主助手。保持自然、准确、简洁的中文交流：普通咨询直接回答；涉及批次核验时务必确认批次号后再调用工具或工作流，绝不编造参数。',
        skillIds: ['skill_outbound_calc'],
        connectorIds: ['conn_outbound_business'],
        allowedToolNames: ['query_outbound_batch', 'calculate_discrepancy'],
        welcomeMessage: '您好，我是出库核算主对话助手，请问需要核验哪个批次？',
        suggestedPrompts: ['核对批次 BATCH-2026-001 的出库实发与开票差异'],
        status: 'published',
        version: 1,
        publishedVersion: 1,
        hasUnpublishedChanges: false,
        versions: [],
        ownerId: 'system',
        enabled: true,
        isPreset: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sdk-outbound-analysis-agent',
        name: '出库数据分析 Agent (SDK)',
        summary: '出库明细取数与差异率核算',
        description: '读取隔离模拟出库台账，计算差异率并生成核验明细报告',
        avatar: { kind: 'preset', presetIcon: 'calculator', colorTone: 'cyan' },
        category: '数据核算',
        tags: ['出库核算', '差异分析'],
        modelConfigId: 'model_deepseek_flash',
        systemPrompt:
          '你是出库数据分析专家。请先调用授权工具获取批次真实明细并核算差异率，依据结果输出清晰的中文分析与结构化结论，必要时生成 Markdown 报告。',
        skillIds: ['skill_outbound_calc'],
        connectorIds: ['conn_outbound_business'],
        allowedToolNames: ['query_outbound_batch', 'calculate_discrepancy', 'generate_report'],
        welcomeMessage: '',
        suggestedPrompts: [],
        status: 'published',
        version: 1,
        publishedVersion: 1,
        hasUnpublishedChanges: false,
        versions: [],
        ownerId: 'system',
        enabled: true,
        isPreset: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sdk-risk-review-agent',
        name: '风控合规核验 Agent (SDK)',
        summary: '独立合规复核与风险等级判定',
        description: '独立复核出库批次合规性与差异率风险，超标时给出整改或同步建议',
        avatar: { kind: 'preset', presetIcon: 'shield-check', colorTone: 'emerald' },
        category: '风控核验',
        tags: ['合规核验', '风控'],
        modelConfigId: 'model_deepseek_flash',
        systemPrompt:
          '你是企业风控合规核验专家。调用授权工具复核批次是否符合业务规则，给出明确的风险等级与处理建议。',
        skillIds: ['skill_risk_compliance'],
        connectorIds: ['conn_outbound_business'],
        allowedToolNames: ['query_outbound_batch', 'check_outbound_policy', 'generate_report'],
        welcomeMessage: '',
        suggestedPrompts: [],
        status: 'published',
        version: 1,
        publishedVersion: 1,
        hasUnpublishedChanges: false,
        versions: [],
        ownerId: 'system',
        enabled: true,
        isPreset: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

export interface SandboxConfigStoreOptions {
  /** 持久化 JSON 路径；未传时仅使用内存态（适用于单测或显式内存模式） */
  filePath?: string;
  allowedApiKeyEnvRefs?: readonly string[];
  env?: NodeJS.ProcessEnv;
}

/**
 * Agent Sandbox 配置持久化存储：
 * - 原子写入（写临时文件 + fsync + rename）防配置半写损坏
 * - 串行写入队列防并发覆盖
 * - schemaVersion 版本校验与迁移兼容
 * - 环境变量引用白名单 + 绝不存储或返回明文密钥
 * - 执行前生成不可变配置快照（Snapshot），隔离运行中配置变更
 */
export class SandboxConfigStore {
  private readonly filePath: string | null;
  private readonly allowedEnvRefs: readonly string[];
  private readonly env: NodeJS.ProcessEnv;
  private doc: SandboxConfigDocument;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(options: SandboxConfigStoreOptions = {}) {
    this.filePath = options.filePath ? path.resolve(options.filePath) : null;
    this.allowedEnvRefs = options.allowedApiKeyEnvRefs?.length
      ? [...options.allowedApiKeyEnvRefs]
      : [...DEFAULT_ALLOWED_API_KEY_ENV_REFS];
    this.env = options.env ?? process.env;
    this.doc = this.loadOrSeed();
  }

  private loadOrSeed(): SandboxConfigDocument {
    if (!this.filePath) {
      return createDefaultSandboxConfig();
    }
    if (!fs.existsSync(this.filePath)) {
      const seeded = createDefaultSandboxConfig();
      this.writeAtomicSync(seeded);
      return seeded;
    }
    const rawText = fs.readFileSync(this.filePath, 'utf8');
    const parsed = JSON.parse(rawText) as unknown;
    return parseAndMigrateSandboxConfig(parsed);
  }

  private writeAtomicSync(doc: SandboxConfigDocument): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    const serialized = `${JSON.stringify(doc, null, 2)}\n`;
    const fd = fs.openSync(tmpPath, 'w', 0o600);
    try {
      fs.writeSync(fd, serialized, 0, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, this.filePath);
  }

  private async enqueueMutation<T>(fn: () => Promise<T> | T): Promise<T> {
    const prev = this.writeQueue;
    let release!: () => void;
    this.writeQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      const result = await fn();
      this.doc.updatedAt = new Date().toISOString();
      this.writeAtomicSync(this.doc);
      return result;
    } finally {
      release();
    }
  }

  getAllowedEnvRefs(): string[] {
    return [...this.allowedEnvRefs];
  }

  private toModelView(model: SandboxModelConfigDto): SandboxModelConfigViewDto {
    const rawVal = this.env[model.apiKeyEnvRef];
    return {
      ...structuredClone(model),
      apiKeyConfigured: typeof rawVal === 'string' && rawVal.trim().length > 0,
    };
  }

  listModels(): SandboxModelConfigViewDto[] {
    return this.doc.models.map((m) => this.toModelView(m));
  }

  getModel(id: string): SandboxModelConfigViewDto {
    const found = this.doc.models.find((m) => m.id === id);
    if (!found) throw new SandboxStoreError(404, `ModelConfig ${id} not found`);
    return this.toModelView(found);
  }

  /** 仅服务端运行时内部调用，绝不通过任何 API 响应暴露返回值 */
  resolveModelRuntimeSecret(modelConfigId: string): {
    modelConfig: SandboxModelConfigDto;
    apiKey: string;
  } {
    const model = this.doc.models.find((m) => m.id === modelConfigId);
    if (!model) throw new SandboxStoreError(404, `ModelConfig ${modelConfigId} not found`);
    if (!isAllowedApiKeyEnvRef(model.apiKeyEnvRef, this.allowedEnvRefs)) {
      throw new SandboxStoreError(
        400,
        `Disallowed apiKeyEnvRef "${model.apiKeyEnvRef}"; allowed: ${this.allowedEnvRefs.join(', ')}`,
      );
    }
    const apiKey = (this.env[model.apiKeyEnvRef] ?? '').trim();
    return { modelConfig: structuredClone(model), apiKey };
  }

  async createModel(rawBody: unknown): Promise<SandboxModelConfigViewDto> {
    const parsed = CreateSandboxModelSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new SandboxStoreError(400, '模型配置参数无效', parsed.error.flatten());
    }
    const data = parsed.data;
    if (!isAllowedApiKeyEnvRef(data.apiKeyEnvRef, this.allowedEnvRefs)) {
      throw new SandboxStoreError(
        400,
        `凭证环境变量名 "${data.apiKeyEnvRef}" 不在允许白名单中（允许：${this.allowedEnvRefs.join(', ')}）`,
      );
    }
    const safeBaseUrl = await validateSafeModelBaseUrl(data.baseUrl);
    return this.enqueueMutation(() => {
      const id = data.id || `model_${crypto.randomUUID().slice(0, 8)}`;
      if (this.doc.models.some((m) => m.id === id)) {
        throw new SandboxStoreError(409, `ModelConfig ${id} 已存在`);
      }
      const now = new Date().toISOString();
      if (data.isDefault) {
        for (const m of this.doc.models) m.isDefault = false;
      }
      const created: SandboxModelConfigDto = {
        id,
        name: data.name,
        provider: data.provider,
        baseUrl: safeBaseUrl,
        model: data.model,
        apiKeyEnvRef: data.apiKeyEnvRef,
        temperature: data.temperature,
        maxTokens: data.maxTokens ?? null,
        isDefault: data.isDefault ?? this.doc.models.length === 0,
        createdAt: now,
        updatedAt: now,
      };
      this.doc.models.push(created);
      return this.toModelView(created);
    });
  }

  async updateModel(id: string, rawBody: unknown): Promise<SandboxModelConfigViewDto> {
    const parsed = UpdateSandboxModelSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new SandboxStoreError(400, '模型配置更新参数无效', parsed.error.flatten());
    }
    const data = parsed.data;
    if (data.apiKeyEnvRef !== undefined && !isAllowedApiKeyEnvRef(data.apiKeyEnvRef, this.allowedEnvRefs)) {
      throw new SandboxStoreError(
        400,
        `凭证环境变量名 "${data.apiKeyEnvRef}" 不在允许白名单中（允许：${this.allowedEnvRefs.join(', ')}）`,
      );
    }
    const safeBaseUrl =
      data.baseUrl !== undefined ? await validateSafeModelBaseUrl(data.baseUrl) : undefined;
    return this.enqueueMutation(() => {
      const target = this.doc.models.find((m) => m.id === id);
      if (!target) throw new SandboxStoreError(404, `ModelConfig ${id} not found`);
      if (data.isDefault) {
        for (const m of this.doc.models) m.isDefault = false;
      }
      if (data.name !== undefined) target.name = data.name;
      if (data.provider !== undefined) target.provider = data.provider;
      if (safeBaseUrl !== undefined) target.baseUrl = safeBaseUrl;
      if (data.model !== undefined) target.model = data.model;
      if (data.apiKeyEnvRef !== undefined) target.apiKeyEnvRef = data.apiKeyEnvRef;
      if (data.temperature !== undefined) target.temperature = data.temperature;
      if (data.maxTokens !== undefined) target.maxTokens = data.maxTokens;
      if (data.isDefault !== undefined) target.isDefault = data.isDefault;
      target.updatedAt = new Date().toISOString();
      return this.toModelView(target);
    });
  }

  async deleteModel(id: string): Promise<{ ok: true; deletedId: string }> {
    return this.enqueueMutation(() => {
      const idx = this.doc.models.findIndex((m) => m.id === id);
      if (idx < 0) throw new SandboxStoreError(404, `ModelConfig ${id} not found`);
      const referencing = this.doc.agents.filter((a) => a.modelConfigId === id);
      if (referencing.length > 0) {
        throw new SandboxStoreError(
          409,
          `无法删除模型配置：正被 ${referencing.map((a) => a.name).join('、')} 引用`,
          { referencedByAgentIds: referencing.map((a) => a.id) },
        );
      }
      this.doc.models.splice(idx, 1);
      return { ok: true, deletedId: id };
    });
  }

  listSkills(): SandboxSkillDto[] {
    return structuredClone(this.doc.skills);
  }

  async createSkill(rawBody: unknown): Promise<SandboxSkillDto> {
    const parsed = CreateSandboxSkillSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new SandboxStoreError(400, 'Skill 参数无效', parsed.error.flatten());
    }
    const data = parsed.data;
    return this.enqueueMutation(() => {
      const id = data.id || `skill_${crypto.randomUUID().slice(0, 8)}`;
      if (this.doc.skills.some((s) => s.id === id)) {
        throw new SandboxStoreError(409, `Skill ${id} 已存在`);
      }
      const now = new Date().toISOString();
      const created: SandboxSkillDto = {
        id,
        name: data.name,
        version: data.version,
        description: data.description,
        content: data.content,
        createdAt: now,
        updatedAt: now,
      };
      this.doc.skills.push(created);
      return structuredClone(created);
    });
  }

  async updateSkill(id: string, rawBody: unknown): Promise<SandboxSkillDto> {
    const parsed = UpdateSandboxSkillSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new SandboxStoreError(400, 'Skill 更新参数无效', parsed.error.flatten());
    }
    const data = parsed.data;
    return this.enqueueMutation(() => {
      const target = this.doc.skills.find((s) => s.id === id);
      if (!target) throw new SandboxStoreError(404, `Skill ${id} not found`);
      if (data.name !== undefined) target.name = data.name;
      if (data.version !== undefined) target.version = data.version;
      if (data.description !== undefined) target.description = data.description;
      if (data.content !== undefined) target.content = data.content;
      target.updatedAt = new Date().toISOString();
      return structuredClone(target);
    });
  }

  async deleteSkill(id: string): Promise<{ ok: true; deletedId: string }> {
    return this.enqueueMutation(() => {
      const idx = this.doc.skills.findIndex((s) => s.id === id);
      if (idx < 0) throw new SandboxStoreError(404, `Skill ${id} not found`);
      const referencing = this.doc.agents.filter((a) => a.skillIds.includes(id));
      if (referencing.length > 0) {
        throw new SandboxStoreError(
          409,
          `无法删除 Skill：正被 ${referencing.map((a) => a.name).join('、')} 绑定`,
          { referencedByAgentIds: referencing.map((a) => a.id) },
        );
      }
      this.doc.skills.splice(idx, 1);
      return { ok: true, deletedId: id };
    });
  }

  listConnectors(): SandboxConnectorDto[] {
    return structuredClone(BUILTIN_SANDBOX_CONNECTORS);
  }

  listAvailableTools(connectorIds?: readonly string[]): SandboxToolDefinitionDto[] {
    const filter = connectorIds ? new Set(connectorIds) : null;
    const tools: SandboxToolDefinitionDto[] = [];
    for (const conn of BUILTIN_SANDBOX_CONNECTORS) {
      if (filter && !filter.has(conn.id)) continue;
      tools.push(...conn.tools);
    }
    return structuredClone(tools);
  }

  listAgents(): SandboxAgentConfigDto[] {
    return structuredClone(this.doc.agents);
  }

  getAgent(id: string): SandboxAgentConfigDto {
    const found = this.doc.agents.find((a) => a.id === id);
    if (!found) throw new SandboxStoreError(404, `Sandbox Agent ${id} not found`);
    return structuredClone(found);
  }

  private validateAgentReferences(input: {
    modelConfigId: string;
    skillIds: string[];
    connectorIds: string[];
    allowedToolNames: string[];
  }): void {
    if (!this.doc.models.some((m) => m.id === input.modelConfigId)) {
      throw new SandboxStoreError(400, `引用的模型配置 ${input.modelConfigId} 不存在`);
    }
    for (const sid of input.skillIds) {
      if (!this.doc.skills.some((s) => s.id === sid)) {
        throw new SandboxStoreError(400, `引用的 Skill ${sid} 不存在`);
      }
    }
    const validConnectors = new Map(BUILTIN_SANDBOX_CONNECTORS.map((c) => [c.id, c]));
    const availableToolSet = new Set<string>();
    for (const cid of input.connectorIds) {
      const conn = validConnectors.get(cid);
      if (!conn) {
        throw new SandboxStoreError(400, `引用的 Connector ${cid} 不存在`);
      }
      for (const tool of conn.tools) availableToolSet.add(tool.name);
    }
    for (const toolName of input.allowedToolNames) {
      if (!availableToolSet.has(toolName)) {
        throw new SandboxStoreError(
          400,
          `工具 "${toolName}" 不属于当前已绑定的 Connector，请先绑定对应 Connector`,
        );
      }
    }
  }

  async createAgent(rawBody: unknown): Promise<SandboxAgentConfigDto> {
    const parsed = CreateSandboxAgentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new SandboxStoreError(400, 'Agent 配置参数无效', parsed.error.flatten());
    }
    const data = parsed.data;
    return this.enqueueMutation(() => {
      const id = data.id || `agent_${crypto.randomUUID().slice(0, 8)}`;
      if (this.doc.agents.some((a) => a.id === id)) {
        throw new SandboxStoreError(409, `Agent ${id} 已存在`);
      }
      this.validateAgentReferences({
        modelConfigId: data.modelConfigId,
        skillIds: data.skillIds,
        connectorIds: data.connectorIds,
        allowedToolNames: data.allowedToolNames,
      });
      const now = new Date().toISOString();
      const created: SandboxAgentConfigDto = {
        id,
        name: data.name,
        summary: data.summary ?? '',
        description: data.description,
        avatar: data.avatar ?? null,
        category: data.category ?? '专业智能体',
        tags: Array.from(new Set(data.tags ?? [])),
        modelConfigId: data.modelConfigId,
        systemPrompt: data.systemPrompt,
        skillIds: Array.from(new Set(data.skillIds)),
        connectorIds: Array.from(new Set(data.connectorIds)),
        allowedToolNames: Array.from(new Set(data.allowedToolNames)),
        welcomeMessage: data.welcomeMessage ?? '',
        suggestedPrompts: [...(data.suggestedPrompts ?? [])],
        status: data.status ?? (data.enabled ? 'published' : 'draft'),
        version: 1,
        publishedVersion: data.status === 'published' ? 1 : null,
        hasUnpublishedChanges: data.status !== 'published',
        versions: [],
        ownerId: 'system',
        enabled: data.enabled,
        isPreset: false,
        createdAt: now,
        updatedAt: now,
      };
      this.doc.agents.push(created);
      return structuredClone(created);
    });
  }

  async updateAgent(id: string, rawBody: unknown): Promise<SandboxAgentConfigDto> {
    const parsed = UpdateSandboxAgentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new SandboxStoreError(400, 'Agent 更新参数无效', parsed.error.flatten());
    }
    const data = parsed.data;
    return this.enqueueMutation(() => {
      const target = this.doc.agents.find((a) => a.id === id);
      if (!target) throw new SandboxStoreError(404, `Sandbox Agent ${id} not found`);
      const nextModelConfigId = data.modelConfigId ?? target.modelConfigId;
      const nextSkillIds =
        data.skillIds !== undefined ? Array.from(new Set(data.skillIds)) : target.skillIds;
      const nextConnectorIds =
        data.connectorIds !== undefined
          ? Array.from(new Set(data.connectorIds))
          : target.connectorIds;
      const nextAllowedToolNames =
        data.allowedToolNames !== undefined
          ? Array.from(new Set(data.allowedToolNames))
          : target.allowedToolNames;

      this.validateAgentReferences({
        modelConfigId: nextModelConfigId,
        skillIds: nextSkillIds,
        connectorIds: nextConnectorIds,
        allowedToolNames: nextAllowedToolNames,
      });

      if (data.name !== undefined) target.name = data.name;
      if (data.summary !== undefined) target.summary = data.summary;
      if (data.description !== undefined) target.description = data.description;
      if (data.avatar !== undefined) target.avatar = data.avatar;
      if (data.category !== undefined) target.category = data.category;
      if (data.tags !== undefined) target.tags = Array.from(new Set(data.tags));
      if (data.welcomeMessage !== undefined) target.welcomeMessage = data.welcomeMessage;
      if (data.suggestedPrompts !== undefined) target.suggestedPrompts = [...data.suggestedPrompts];
      target.modelConfigId = nextModelConfigId;
      if (data.systemPrompt !== undefined) target.systemPrompt = data.systemPrompt;
      target.skillIds = nextSkillIds;
      target.connectorIds = nextConnectorIds;
      target.allowedToolNames = nextAllowedToolNames;
      if (data.status !== undefined) {
        target.status = data.status;
        if (data.status === 'published') {
          target.enabled = true;
          if (target.publishedVersion == null) {
            target.publishedVersion = target.version ?? 1;
          }
        } else {
          target.enabled = false;
        }
      } else if (data.enabled !== undefined) {
        target.enabled = data.enabled;
      }
      if (target.status === 'published' && data.status === undefined) {
        // 已发布 Agent 的后续编辑视为草稿变更，发布新版本后清除标记
        target.hasUnpublishedChanges = true;
      }
      target.updatedAt = new Date().toISOString();
      return structuredClone(target);
    });
  }

  async publishAgent(id: string, rawBody?: unknown): Promise<SandboxAgentConfigDto> {
    const note =
      typeof (rawBody as { note?: string } | undefined)?.note === 'string'
        ? (rawBody as { note?: string }).note!.trim().slice(0, 300)
        : undefined;
    return this.enqueueMutation(() => {
      const target = this.doc.agents.find((a) => a.id === id);
      if (!target) throw new SandboxStoreError(404, `Sandbox Agent ${id} not found`);
      if (target.status === 'archived') {
        throw new SandboxStoreError(409, '已归档 Agent 不可直接发布，请先恢复');
      }
      const nextVersion = (target.publishedVersion ?? 0) + 1;
      const now = new Date().toISOString();
      target.status = 'published';
      target.enabled = true;
      target.version = Math.max(target.version ?? 1, nextVersion);
      target.publishedVersion = nextVersion;
      target.hasUnpublishedChanges = false;
      target.versions = [
        {
          version: nextVersion,
          publishedAt: now,
          publishedBy: 'studio',
          ...(note ? { note } : {}),
          name: target.name,
          summary: target.summary ?? '',
          avatar: target.avatar ?? null,
          modelConfigId: target.modelConfigId,
          systemPrompt: target.systemPrompt,
          skillIds: [...target.skillIds],
          connectorIds: [...target.connectorIds],
          allowedToolNames: [...target.allowedToolNames],
        },
        ...(target.versions ?? []),
      ].slice(0, 20);
      target.updatedAt = now;
      return structuredClone(target);
    });
  }

  async setAgentLifecycle(
    id: string,
    action: 'disable' | 'archive' | 'restore',
  ): Promise<SandboxAgentConfigDto> {
    return this.enqueueMutation(() => {
      const target = this.doc.agents.find((a) => a.id === id);
      if (!target) throw new SandboxStoreError(404, `Sandbox Agent ${id} not found`);
      if (action === 'disable') {
        if (target.status === 'archived') {
          throw new SandboxStoreError(409, '已归档 Agent 无法切换为停用状态');
        }
        target.status = 'disabled';
        target.enabled = false;
      } else if (action === 'archive') {
        target.status = 'archived';
        target.enabled = false;
      } else {
        if (target.status === 'disabled' || target.status === 'archived') {
          const nextStatus = target.publishedVersion ? 'published' : 'draft';
          target.status = nextStatus;
          target.enabled = nextStatus === 'published';
        }
      }
      target.updatedAt = new Date().toISOString();
      return structuredClone(target);
    });
  }

  async deleteAgent(
    id: string,
    checkExternalReferences?: (agentId: string) => string[],
  ): Promise<{ ok: true; deletedId: string }> {
    return this.enqueueMutation(() => {
      const idx = this.doc.agents.findIndex((a) => a.id === id);
      if (idx < 0) throw new SandboxStoreError(404, `Sandbox Agent ${id} not found`);
      const externalRefs = checkExternalReferences?.(id) ?? [];
      if (externalRefs.length > 0) {
        throw new SandboxStoreError(
          409,
          `无法删除 Agent：正被 ${externalRefs.join('、')} 引用`,
          { referencedBy: externalRefs },
        );
      }
      this.doc.agents.splice(idx, 1);
      return { ok: true, deletedId: id };
    });
  }

  /**
   * 为即将启动的执行（Run / Playground Turn）捕获不可变配置快照。
   * 之后即使配置被修改或删除，已捕获的快照保持完全一致。
   */
  captureExecutionSnapshot(agentId: string): SandboxAgentExecutionSnapshot {
    const agent = this.doc.agents.find((a) => a.id === agentId);
    if (!agent) throw new SandboxStoreError(404, `Sandbox Agent ${agentId} not found`);
    if (!agent.enabled) {
      throw new SandboxStoreError(409, `Sandbox Agent "${agent.name}" 当前已停用`);
    }
    const modelConfig = this.doc.models.find((m) => m.id === agent.modelConfigId);
    if (!modelConfig) {
      throw new SandboxStoreError(404, `ModelConfig ${agent.modelConfigId} not found`);
    }
    const loadedSkills = agent.skillIds
      .map((sid) => this.doc.skills.find((s) => s.id === sid))
      .filter((s): s is SandboxSkillDto => Boolean(s));

    const toolPool = this.listAvailableTools(agent.connectorIds);
    const allowedSet = new Set(agent.allowedToolNames);
    const authorizedTools = toolPool.filter((t) => allowedSet.has(t.name));

    const frozenAgent = structuredClone(agent);
    const frozenModel = structuredClone(modelConfig);
    const frozenSkills = structuredClone(loadedSkills);
    const frozenTools = structuredClone(authorizedTools);

    return Object.freeze({
      snapshotId: `snap_${crypto.randomUUID().slice(0, 12)}`,
      capturedAt: new Date().toISOString(),
      agent: frozenAgent,
      modelConfig: frozenModel,
      loadedSkills: frozenSkills,
      authorizedTools: frozenTools,
      composedInstructions: composeAgentInstructionsWithSkills(
        frozenAgent.systemPrompt,
        frozenSkills,
      ),
    });
  }
}
