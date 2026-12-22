import crypto from 'node:crypto';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type {
  CreateModelDefinitionRequest,
  CreateModelProviderRequest,
  ModelBrand,
  ModelDefinitionDto,
  ModelPlaygroundRequest,
  ModelPlaygroundResponse,
  ModelProviderDto,
  ModelProviderProtocol,
  ModelRuntimeOptionsDto,
  UpdateModelDefinitionRequest,
  UpdateModelProviderRequest,
} from '@studio/contracts';
import { resolveAgentProviderMode, resolveSandboxServiceBaseUrl } from '../adapters/provider-config.js';
import { decryptSecret, encryptSecret } from '../common/secret-cipher.js';
import {
  createSafeModelFetch,
  ModelUrlSecurityError,
  validateSafeModelBaseUrl,
} from '../common/url-security.js';
import type { StudioDb } from '../db/client.js';
import { modelDefinitions, modelProviders } from '../db/schema.js';
import { AttachmentService, toOpenAiChatContentParts } from './attachment.service.js';
import { STUDIO_DB } from './studio.tokens.js';

const DEFAULT_PROVIDERS = [
  {
    id: 'prov_deepseek',
    name: 'DeepSeek',
    protocol: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    apiKeyEnvRef: 'DEEPSEEK_API_KEY',
    enabled: true,
    status: 'connected',
  },
  {
    id: 'prov_openai',
    name: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnvRef: 'OPENAI_API_KEY',
    enabled: true,
    status: 'untested',
  },
  {
    id: 'prov_qwen',
    name: 'Qwen (DashScope)',
    protocol: 'openai-compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyEnvRef: 'DASHSCOPE_API_KEY',
    enabled: true,
    status: 'untested',
  },
] as const;

const SANDBOX_MODEL_CATALOG: ModelDefinitionDto[] = [
  {
    id: 'deepseek-chat',
    providerId: 'prov_deepseek',
    providerName: 'DeepSeek',
    brand: 'deepseek',
    name: 'DeepSeek V3 (Chat)',
    contextWindow: 65536,
    capabilities: {
      vision: false,
      tools: true,
      reasoning: false,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: 0.3,
      maxTokens: 4096,
    },
    source: 'sandbox',
    configured: true,
    enabled: true,
    isDefault: true,
    discovered: false,
  },
  {
    id: 'deepseek-reasoner',
    providerId: 'prov_deepseek',
    providerName: 'DeepSeek',
    brand: 'deepseek',
    name: 'DeepSeek R1 (Reasoner)',
    contextWindow: 65536,
    capabilities: {
      vision: false,
      tools: true,
      reasoning: true,
      structuredOutput: true,
    },
    defaultParams: {
      reasoningEffort: 'medium',
      maxTokens: 8192,
    },
    source: 'sandbox',
    configured: true,
    enabled: true,
    isDefault: false,
    discovered: false,
  },
  {
    id: 'gpt-4o',
    providerId: 'prov_openai',
    providerName: 'OpenAI',
    brand: 'openai',
    name: 'GPT-4o (Vision)',
    contextWindow: 128000,
    capabilities: {
      vision: true,
      tools: true,
      reasoning: true,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: 0.2,
      reasoningEffort: 'medium',
      maxTokens: 4096,
    },
    source: 'sandbox',
    configured: false,
    enabled: true,
    isDefault: false,
    discovered: false,
  },
  {
    id: 'qwen-vl-max',
    providerId: 'prov_qwen',
    providerName: 'Qwen (DashScope)',
    brand: 'qwen',
    name: 'Qwen-VL-Max (Multimodal)',
    contextWindow: 32768,
    capabilities: {
      vision: true,
      tools: true,
      reasoning: false,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: 0.2,
      maxTokens: 4096,
    },
    source: 'sandbox',
    configured: false,
    enabled: true,
    isDefault: false,
    discovered: false,
  },
];

function resolveEnvApiKey(envRef: string): string | null {
  const val = process.env[envRef]?.trim();
  return val && val.length > 0 ? val : null;
}

function normalizeModelsEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/v1') ? `${trimmed}/models` : `${trimmed}/v1/models`;
}

function normalizeChatEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/v1')
    ? `${trimmed}/chat/completions`
    : `${trimmed}/chat/completions`;
}

function inferCapabilitiesFromModelId(id: string): {
  brand: ModelBrand;
  vision: boolean;
  reasoning: boolean;
} {
  const lower = id.toLowerCase();
  const brand: ModelBrand = lower.includes('deepseek')
    ? 'deepseek'
    : lower.includes('gpt') || lower.startsWith('o1') || lower.startsWith('o3') || lower.startsWith('o4')
      ? 'openai'
      : lower.includes('claude')
        ? 'anthropic'
        : lower.includes('qwen')
          ? 'qwen'
          : lower.includes('gemini')
            ? 'google'
            : 'custom';
  const vision = /(vl|vision|4o|gemini|claude-3|claude-4)/i.test(lower);
  const reasoning = /(reasoner|r1|o1|o3|o4|thinking)/i.test(lower);
  return { brand, vision, reasoning };
}

@Injectable()
export class ModelsService {
  private seeded = false;
  private seedPromise: Promise<void> | null = null;

  constructor(
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
    @Optional() private readonly attachmentService?: AttachmentService,
  ) {}

  private async ensureSeeded(): Promise<void> {
    if (!this.db || this.seeded) return;
    if (!this.seedPromise) {
      this.seedPromise = (async () => {
        const existingProviders = await this.db!
          .select({ id: modelProviders.id })
          .from(modelProviders)
          .limit(1);
        if (existingProviders.length === 0) {
          for (const p of DEFAULT_PROVIDERS) {
            const hasKey = Boolean(resolveEnvApiKey(p.apiKeyEnvRef));
            await this.db!
              .insert(modelProviders)
              .values({
                id: p.id,
                name: p.name,
                protocol: p.protocol,
                baseUrl: p.baseUrl,
                apiKeyEnvRef: p.apiKeyEnvRef,
                enabled: p.enabled,
                status: hasKey ? 'connected' : p.status,
              })
              .onConflictDoNothing();
          }
          for (const m of SANDBOX_MODEL_CATALOG) {
            await this.db!
              .insert(modelDefinitions)
              .values({
                id: m.id,
                providerId: m.providerId,
                modelId: m.id,
                name: m.name,
                brand: m.brand,
                contextWindow: m.contextWindow,
                capabilitiesJson: m.capabilities,
                defaultParamsJson: m.defaultParams ?? null,
                enabled: m.enabled,
                isDefault: m.isDefault,
                source: m.source,
                discovered: m.discovered,
              })
              .onConflictDoNothing();
          }
        }
        this.seeded = true;
      })().finally(() => {
        this.seedPromise = null;
      });
    }
    await this.seedPromise;
  }

  private toProviderDto(row: typeof modelProviders.$inferSelect): ModelProviderDto {
    const hasKey = Boolean(row.apiKeyEncrypted?.trim() || resolveEnvApiKey(row.apiKeyEnvRef));
    return {
      id: row.id,
      name: row.name,
      protocol: row.protocol as ModelProviderProtocol,
      baseUrl: row.baseUrl,
      apiKeyEnvRef: row.apiKeyEnvRef,
      hasApiKey: hasKey,
      enabled: row.enabled,
      status: !row.enabled
        ? 'disabled'
        : (row.status as ModelProviderDto['status']),
      lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
      lastError: row.lastError ?? null,
    };
  }

  async listProviders(): Promise<{ mode: 'sandbox' | 'workbench'; providers: ModelProviderDto[] }> {
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench' || !this.db) {
      return {
        mode,
        providers: DEFAULT_PROVIDERS.map((p) => ({
          id: p.id,
          name: p.name,
          protocol: p.protocol as ModelProviderProtocol,
          baseUrl: p.baseUrl,
          apiKeyEnvRef: p.apiKeyEnvRef,
          hasApiKey: Boolean(resolveEnvApiKey(p.apiKeyEnvRef)),
          enabled: p.enabled,
          status: resolveEnvApiKey(p.apiKeyEnvRef) ? 'connected' : 'untested',
          lastTestedAt: null,
          lastError: null,
        })),
      };
    }
    await this.ensureSeeded();
    const rows = await this.db
      .select()
      .from(modelProviders)
      .orderBy(asc(modelProviders.createdAt));
    return {
      mode,
      providers: rows.map((r) => this.toProviderDto(r)),
    };
  }

  async createProvider(input: CreateModelProviderRequest): Promise<ModelProviderDto> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    let safeBaseUrl: string;
    try {
      safeBaseUrl = await validateSafeModelBaseUrl(input.baseUrl);
    } catch (err) {
      if (err instanceof ModelUrlSecurityError) {
        throw new BadRequestException(err.message);
      }
      throw err;
    }
    const id = `prov_${crypto.randomBytes(5).toString('hex')}`;
    const encryptedKey = input.apiKey?.trim() ? encryptSecret(input.apiKey.trim()) : null;
    const hasKey = Boolean(encryptedKey || resolveEnvApiKey(input.apiKeyEnvRef));
    const [row] = await this.db
      .insert(modelProviders)
      .values({
        id,
        name: input.name.trim(),
        protocol: input.protocol,
        baseUrl: safeBaseUrl,
        apiKeyEnvRef: input.apiKeyEnvRef.trim(),
        apiKeyEncrypted: encryptedKey,
        enabled: input.enabled ?? true,
        status: hasKey ? 'untested' : 'untested',
      })
      .returning();
    return this.toProviderDto(row!);
  }

  async updateProvider(id: string, input: UpdateModelProviderRequest): Promise<ModelProviderDto> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const [existing] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, id))
      .limit(1);
    if (!existing) throw new NotFoundException(`Provider ${id} not found`);
    let safeBaseUrl: string | undefined;
    if (input.baseUrl !== undefined) {
      try {
        safeBaseUrl = await validateSafeModelBaseUrl(input.baseUrl);
      } catch (err) {
        if (err instanceof ModelUrlSecurityError) {
          throw new BadRequestException(err.message);
        }
        throw err;
      }
    }
    const [row] = await this.db
      .update(modelProviders)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.protocol !== undefined ? { protocol: input.protocol } : {}),
        ...(safeBaseUrl !== undefined ? { baseUrl: safeBaseUrl } : {}),
        ...(input.apiKeyEnvRef !== undefined ? { apiKeyEnvRef: input.apiKeyEnvRef.trim() } : {}),
        ...(input.apiKey !== undefined
          ? { apiKeyEncrypted: input.apiKey.trim() ? encryptSecret(input.apiKey.trim()) : null }
          : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        updatedAt: new Date(),
      })
      .where(eq(modelProviders.id, id))
      .returning();
    return this.toProviderDto(row!);
  }

  async deleteProvider(id: string): Promise<{ ok: true }> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const deleted = await this.db
      .delete(modelProviders)
      .where(eq(modelProviders.id, id))
      .returning({ id: modelProviders.id });
    if (deleted.length === 0) throw new NotFoundException(`Provider ${id} not found`);
    return { ok: true };
  }

  private resolveSecretForProviderRow(row: typeof modelProviders.$inferSelect): string | null {
    const decrypted = decryptSecret(row.apiKeyEncrypted);
    return decrypted || resolveEnvApiKey(row.apiKeyEnvRef);
  }

  async testProviderConnectivity(id: string): Promise<{
    ok: boolean;
    provider: ModelProviderDto;
    discoveredCount?: number;
    message: string;
  }> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const [row] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Provider ${id} not found`);

    const secret = this.resolveSecretForProviderRow(row);
    const now = new Date();
    if (!secret) {
      const [updated] = await this.db
        .update(modelProviders)
        .set({
          status: 'error',
          lastTestedAt: now,
          lastError: `未检测到可用密钥（环境变量 ${row.apiKeyEnvRef} 或本地密钥为空）`,
          updatedAt: now,
        })
        .where(eq(modelProviders.id, id))
        .returning();
      return {
        ok: false,
        provider: this.toProviderDto(updated!),
        message: updated!.lastError!,
      };
    }

    try {
      const safeBaseUrl = await validateSafeModelBaseUrl(row.baseUrl);
      const endpoint = normalizeModelsEndpoint(safeBaseUrl);
      const safeFetch = createSafeModelFetch();
      const res = await safeFetch(endpoint, {
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        const errMsg = `HTTP ${res.status} ${res.statusText}`;
        const [updated] = await this.db
          .update(modelProviders)
          .set({ status: 'error', lastTestedAt: now, lastError: errMsg, updatedAt: now })
          .where(eq(modelProviders.id, id))
          .returning();
        return { ok: false, provider: this.toProviderDto(updated!), message: `连接失败：${errMsg}` };
      }
      const json = (await res.json()) as { data?: Array<{ id?: string }> };
      const count = Array.isArray(json.data) ? json.data.length : 0;
      const [updated] = await this.db
        .update(modelProviders)
        .set({ status: 'connected', lastTestedAt: now, lastError: null, updatedAt: now })
        .where(eq(modelProviders.id, id))
        .returning();
      return {
        ok: true,
        provider: this.toProviderDto(updated!),
        discoveredCount: count,
        message: `连通成功，检测到 ${count} 个可用模型`,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const [updated] = await this.db
        .update(modelProviders)
        .set({ status: 'error', lastTestedAt: now, lastError: errMsg, updatedAt: now })
        .where(eq(modelProviders.id, id))
        .returning();
      return { ok: false, provider: this.toProviderDto(updated!), message: `请求异常：${errMsg}` };
    }
  }

  async syncProviderModels(id: string): Promise<{
    ok: boolean;
    syncedCount: number;
    models: ModelDefinitionDto[];
    message: string;
  }> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const [row] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Provider ${id} not found`);

    const secret = this.resolveSecretForProviderRow(row);
    if (!secret) {
      return {
        ok: false,
        syncedCount: 0,
        models: [],
        message: `未配置密钥（${row.apiKeyEnvRef}），无法同步模型列表`,
      };
    }

    try {
      const safeBaseUrl = await validateSafeModelBaseUrl(row.baseUrl);
      const endpoint = normalizeModelsEndpoint(safeBaseUrl);
      const safeFetch = createSafeModelFetch();
      const res = await safeFetch(endpoint, {
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return {
          ok: false,
          syncedCount: 0,
          models: [],
          message: `模型发现接口返回 HTTP ${res.status}`,
        };
      }
      const json = (await res.json()) as { data?: Array<{ id?: string }> };
      const items = Array.isArray(json.data) ? json.data : [];
      let syncedCount = 0;
      for (const item of items) {
        const modelId = item.id?.trim();
        if (!modelId) continue;
        const [ownedBySame] = await this.db
          .select({ id: modelDefinitions.id })
          .from(modelDefinitions)
          .where(and(eq(modelDefinitions.providerId, row.id), eq(modelDefinitions.modelId, modelId)))
          .limit(1);
        if (ownedBySame) {
          syncedCount++;
          continue;
        }
        const [existingId] = await this.db
          .select({ id: modelDefinitions.id })
          .from(modelDefinitions)
          .where(eq(modelDefinitions.id, modelId))
          .limit(1);
        const pkId = existingId ? `${row.id}:${modelId}` : modelId;
        const inferred = inferCapabilitiesFromModelId(modelId);
        await this.db
          .insert(modelDefinitions)
          .values({
            id: pkId,
            providerId: row.id,
            modelId,
            name: modelId,
            brand: inferred.brand,
            contextWindow: 65536,
            capabilitiesJson: {
              vision: inferred.vision,
              tools: true,
              reasoning: inferred.reasoning,
              structuredOutput: true,
            },
            defaultParamsJson: { temperature: 0.3, maxTokens: 4096 },
            enabled: true,
            isDefault: false,
            source: 'sandbox',
            discovered: true,
          })
          .onConflictDoNothing();
        syncedCount++;
      }
      await this.db
        .update(modelProviders)
        .set({ status: 'connected', lastTestedAt: new Date(), lastError: null, updatedAt: new Date() })
        .where(eq(modelProviders.id, id));
      const { models } = await this.listModels(true);
      return {
        ok: true,
        syncedCount,
        models: models.filter((m) => m.providerId === row.id),
        message: `已同步 ${syncedCount} 个官方发现模型`,
      };
    } catch (err) {
      return {
        ok: false,
        syncedCount: 0,
        models: [],
        message: `同步失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * 统一获取当前运行环境可用模型列表（兼容 Sandbox 与 Workbench）：
   * 严禁向前端暴露任何 API Key 或内部凭证。
   */
  async listModels(includeDisabled = false): Promise<{
    mode: 'sandbox' | 'workbench';
    models: ModelDefinitionDto[];
  }> {
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench') {
      const envModelId = process.env.WORKBENCH_DEFAULT_MODEL?.trim() || 'workbench-default';
      return {
        mode: 'workbench',
        models: [
          {
            id: envModelId,
            providerId: 'workbench',
            providerName: 'Workbench Platform',
            brand: 'custom',
            name: 'Workbench 平台托管模型',
            contextWindow: 128000,
            capabilities: {
              vision: process.env.WORKBENCH_VISION_ENABLED === 'true',
              tools: true,
              reasoning: true,
              structuredOutput: true,
            },
            defaultParams: {
              reasoningEffort: 'medium',
            },
            source: 'workbench',
            configured: true,
            enabled: true,
            isDefault: true,
            discovered: false,
          },
        ],
      };
    }

    if (!this.db) {
      const models: ModelDefinitionDto[] = SANDBOX_MODEL_CATALOG.map((m) => ({
        ...m,
        configured:
          m.providerId === 'prov_deepseek'
            ? true
            : m.providerId === 'prov_openai'
              ? Boolean(resolveEnvApiKey('OPENAI_API_KEY'))
              : Boolean(resolveEnvApiKey('DASHSCOPE_API_KEY') || resolveEnvApiKey('QWEN_API_KEY')),
      }));
      return { mode: 'sandbox', models };
    }

    await this.ensureSeeded();
    const provRows = await this.db.select().from(modelProviders);
    const provMap = new Map(provRows.map((p) => [p.id, p]));
    const modelRows = await this.db
      .select()
      .from(modelDefinitions)
      .orderBy(asc(modelDefinitions.createdAt));

    const models: ModelDefinitionDto[] = [];
    for (const r of modelRows) {
      const prov = provMap.get(r.providerId);
      if (!includeDisabled && (!r.enabled || (prov && !prov.enabled))) continue;
      const configured = prov ? Boolean(this.resolveSecretForProviderRow(prov)) : false;
      models.push({
        id: r.id,
        providerId: r.providerId,
        providerName: prov?.name ?? r.providerId,
        brand: (r.brand as ModelBrand) ?? 'custom',
        name: r.name,
        contextWindow: r.contextWindow,
        capabilities: r.capabilitiesJson,
        defaultParams: (r.defaultParamsJson ?? undefined) as ModelDefinitionDto['defaultParams'],
        source: 'sandbox',
        configured,
        enabled: r.enabled,
        isDefault: r.isDefault,
        discovered: r.discovered,
      });
    }

    return { mode: 'sandbox', models };
  }

  async createModel(input: CreateModelDefinitionRequest): Promise<ModelDefinitionDto> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const [prov] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, input.providerId))
      .limit(1);
    if (!prov) throw new NotFoundException(`Provider ${input.providerId} not found`);

    if (input.isDefault) {
      await this.db.update(modelDefinitions).set({ isDefault: false });
    }
    const cleanModelId = input.modelId.trim();
    const [existingId] = await this.db
      .select({ id: modelDefinitions.id })
      .from(modelDefinitions)
      .where(eq(modelDefinitions.id, cleanModelId))
      .limit(1);
    const pkId = existingId ? `${input.providerId}:${cleanModelId}` : cleanModelId;
    const [row] = await this.db
      .insert(modelDefinitions)
      .values({
        id: pkId,
        providerId: input.providerId,
        modelId: cleanModelId,
        name: input.name.trim(),
        brand: input.brand,
        contextWindow: input.contextWindow,
        capabilitiesJson: input.capabilities,
        defaultParamsJson: input.defaultParams ?? null,
        enabled: input.enabled,
        isDefault: input.isDefault,
        source: 'sandbox',
        discovered: false,
      })
      .returning();
    const { models } = await this.listModels(true);
    return models.find((m) => m.id === row!.id)!;
  }

  async updateModel(id: string, input: UpdateModelDefinitionRequest): Promise<ModelDefinitionDto> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const [existing] = await this.db
      .select()
      .from(modelDefinitions)
      .where(eq(modelDefinitions.id, id))
      .limit(1);
    if (!existing) throw new NotFoundException(`Model ${id} not found`);

    if (input.isDefault) {
      await this.db.update(modelDefinitions).set({ isDefault: false });
    }

    await this.db
      .update(modelDefinitions)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.brand !== undefined ? { brand: input.brand } : {}),
        ...(input.contextWindow !== undefined ? { contextWindow: input.contextWindow } : {}),
        ...(input.capabilities !== undefined ? { capabilitiesJson: input.capabilities } : {}),
        ...(input.defaultParams !== undefined ? { defaultParamsJson: input.defaultParams } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        updatedAt: new Date(),
      })
      .where(eq(modelDefinitions.id, id));
    const { models } = await this.listModels(true);
    return models.find((m) => m.id === id)!;
  }

  async deleteModel(id: string): Promise<{ ok: true }> {
    if (!this.db) throw new Error('Database not available');
    await this.ensureSeeded();
    const deleted = await this.db
      .delete(modelDefinitions)
      .where(eq(modelDefinitions.id, id))
      .returning({ id: modelDefinitions.id });
    if (deleted.length === 0) throw new NotFoundException(`Model ${id} not found`);
    return { ok: true };
  }

  async getModel(modelId: string): Promise<ModelDefinitionDto | null> {
    const { models } = await this.listModels(true);
    return models.find((m) => m.id === modelId) ?? null;
  }

  async testModelConnectivity(modelId: string): Promise<{
    ok: boolean;
    modelId: string;
    source: 'sandbox' | 'workbench';
    message: string;
  }> {
    const model = await this.getModel(modelId);
    if (!model) {
      return {
        ok: false,
        modelId,
        source: resolveAgentProviderMode(),
        message: `未在模型注册表中找到模型 ${modelId}`,
      };
    }
    if (model.source === 'sandbox') {
      const sandboxUrl = resolveSandboxServiceBaseUrl();
      try {
        const res = await fetch(`${sandboxUrl}/health`, { signal: AbortSignal.timeout(3000) });
        if (!res.ok) {
          return {
            ok: false,
            modelId,
            source: 'sandbox',
            message: `Sandbox 运行时不可达（HTTP ${res.status}）`,
          };
        }
      } catch {
        return {
          ok: false,
          modelId,
          source: 'sandbox',
          message: 'Sandbox 运行时连接超时',
        };
      }
    }
    return {
      ok: model.configured,
      modelId,
      source: model.source,
      message: model.configured
        ? `${model.name} 配置与运行时就绪`
        : `${model.name} 尚未配置对应供应商密钥`,
    };
  }

  async resolveRuntimeModel(modelOptions?: ModelRuntimeOptionsDto): Promise<{
    modelId: string;
    providerId: string;
    providerName: string;
    baseUrl: string;
    apiKey: string;
    capabilities: ModelDefinitionDto['capabilities'];
    reasoningEffort?: 'low' | 'medium' | 'high';
    enableVision: boolean;
  } | null> {
    if (!this.db) return null;
    const { models } = await this.listModels(false);
    const requestedId = modelOptions?.modelId?.trim();
    const target =
      (requestedId ? models.find((m) => m.id === requestedId) : undefined) ??
      models.find((m) => m.isDefault) ??
      models[0];
    if (!target) return null;

    const [prov] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, target.providerId))
      .limit(1);
    if (!prov || !prov.enabled) return null;

    const apiKey = this.resolveSecretForProviderRow(prov);
    if (!apiKey) return null;

    const safeBaseUrl = await validateSafeModelBaseUrl(prov.baseUrl);
    const [defRow] = await this.db
      .select({ modelId: modelDefinitions.modelId })
      .from(modelDefinitions)
      .where(eq(modelDefinitions.id, target.id))
      .limit(1);

    return {
      modelId: defRow?.modelId ?? target.id,
      providerId: prov.id,
      providerName: prov.name,
      baseUrl: safeBaseUrl,
      apiKey,
      capabilities: target.capabilities,
      ...(target.capabilities.reasoning
        ? {
            reasoningEffort:
              modelOptions?.reasoningEffort ?? target.defaultParams?.reasoningEffort ?? 'medium',
          }
        : {}),
      enableVision: Boolean(target.capabilities.vision) && modelOptions?.enableVision !== false,
    };
  }

  async runPlayground(
    input: ModelPlaygroundRequest,
    actor?: { userId: string; role: string },
  ): Promise<ModelPlaygroundResponse> {
    const startedAt = Date.now();
    const model = await this.getModel(input.modelId);
    if (!model) {
      return {
        ok: false,
        modelId: input.modelId,
        providerName: 'unknown',
        content: '',
        ttftMs: null,
        durationMs: Date.now() - startedAt,
        usage: null,
        error: `未找到模型 ${input.modelId}`,
      };
    }

    let baseUrl = 'https://api.deepseek.com';
    let secret: string | null = resolveEnvApiKey('DEEPSEEK_API_KEY');
    if (this.db) {
      const [prov] = await this.db
        .select()
        .from(modelProviders)
        .where(eq(modelProviders.id, model.providerId))
        .limit(1);
      if (prov) {
        baseUrl = prov.baseUrl;
        secret = this.resolveSecretForProviderRow(prov);
      }
    }

    if (!secret) {
      return {
        ok: false,
        modelId: model.id,
        providerName: model.providerName,
        content: '',
        ttftMs: null,
        durationMs: Date.now() - startedAt,
        usage: null,
        error: `供应商 ${model.providerName} 未配置有效 API Key，无法发起真实模型调试`,
      };
    }

    let safeBaseUrl: string;
    try {
      safeBaseUrl = await validateSafeModelBaseUrl(baseUrl);
    } catch (err) {
      return {
        ok: false,
        modelId: model.id,
        providerName: model.providerName,
        content: '',
        ttftMs: null,
        durationMs: Date.now() - startedAt,
        usage: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const endpoint = normalizeChatEndpoint(safeBaseUrl);
    let userContent: string | Array<Record<string, unknown>> = input.prompt;
    if (input.attachmentIds?.length && this.attachmentService) {
      const ctx = await this.attachmentService.buildModelContextForAttachments({
        attachmentIds: input.attachmentIds,
        actor,
        capabilities: model.capabilities,
        enableVision: model.capabilities.vision,
      });
      if (ctx.contentParts.some((p) => p.type === 'input_image')) {
        userContent = [
          { type: 'text', text: input.prompt },
          ...toOpenAiChatContentParts(ctx.contentParts),
        ];
      } else if (ctx.contentParts.length > 0) {
        const textContext = ctx.contentParts
          .filter((p): p is { type: 'input_text'; text: string } => p.type === 'input_text')
          .map((p) => p.text)
          .join('\n\n');
        userContent = `${input.prompt}\n\n${textContext}`;
      }
    }

    const messages = [
      ...(input.systemPrompt?.trim()
        ? [{ role: 'system', content: input.systemPrompt.trim() }]
        : []),
      { role: 'user', content: userContent },
    ];

    try {
      const safeFetch = createSafeModelFetch();
      const res = await safeFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          model: model.id,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          ...(typeof input.temperature === 'number' ? { temperature: input.temperature } : {}),
          ...(typeof input.maxTokens === 'number' ? { max_tokens: input.maxTokens } : {}),
          ...(input.reasoningEffort && model.capabilities.reasoning
            ? { reasoning_effort: input.reasoningEffort }
            : {}),
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        const durationMs = Date.now() - startedAt;
        const errBody = await res.text().catch(() => '');
        return {
          ok: false,
          modelId: model.id,
          providerName: model.providerName,
          content: '',
          ttftMs: null,
          durationMs,
          usage: null,
          error: `HTTP ${res.status}: ${errBody.slice(0, 300)}`,
        };
      }

      if (!res.body) {
        const durationMs = Date.now() - startedAt;
        return {
          ok: false,
          modelId: model.id,
          providerName: model.providerName,
          content: '',
          ttftMs: null,
          durationMs,
          usage: null,
          error: '流式响应体为空',
        };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let content = '';
      let reasoningContent = '';
      let ttftMs: number | null = null;
      let usage: ModelPlaygroundResponse['usage'] = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const chunk = JSON.parse(payload) as {
              choices?: Array<{
                delta?: {
                  content?: string | null;
                  reasoning_content?: string | null;
                };
              }>;
              usage?: {
                prompt_tokens?: number;
                completion_tokens?: number;
                total_tokens?: number;
              } | null;
            };
            const delta = chunk.choices?.[0]?.delta;
            if (delta?.reasoning_content) {
              if (ttftMs === null) {
                ttftMs = Date.now() - startedAt;
              }
              reasoningContent += delta.reasoning_content;
            }
            if (delta?.content) {
              if (ttftMs === null) {
                ttftMs = Date.now() - startedAt;
              }
              content += delta.content;
            }
            if (chunk.usage) {
              usage = {
                promptTokens: chunk.usage.prompt_tokens ?? 0,
                completionTokens: chunk.usage.completion_tokens ?? 0,
                totalTokens: chunk.usage.total_tokens ?? 0,
              };
            }
          } catch {
            // 忽略非 JSON 心跳或分片异常行
          }
        }
      }

      const durationMs = Date.now() - startedAt;
      return {
        ok: true,
        modelId: model.id,
        providerName: model.providerName,
        content,
        ...(reasoningContent ? { reasoningContent } : {}),
        ttftMs,
        durationMs,
        usage,
      };
    } catch (err) {
      return {
        ok: false,
        modelId: model.id,
        providerName: model.providerName,
        content: '',
        ttftMs: null,
        durationMs: Date.now() - startedAt,
        usage: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
