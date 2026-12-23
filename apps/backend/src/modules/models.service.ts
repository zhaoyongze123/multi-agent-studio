import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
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
import { resolveAgentProviderMode } from '../adapters/provider-config.js';
import { decryptSecret, encryptSecret } from '../common/secret-cipher.js';
import {
  createSafeModelFetch,
  ModelUrlSecurityError,
  validateSafeModelBaseUrl,
} from '../common/url-security.js';
import type { StudioDb } from '../db/client.js';
import { modelDefinitions, modelProviderAuditLogs, modelProviders } from '../db/schema.js';
import { AttachmentService, toOpenAiChatContentParts } from './attachment.service.js';
import { STUDIO_DB } from './studio.tokens.js';

/** 允许通过服务端环境变量引用密钥的白名单，防止任意环境变量（如 DATABASE_URL）被读取外发 */
const ALLOWED_PROVIDER_ENV_REFS = new Set([
  'DEEPSEEK_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GOOGLE_API_KEY',
  'SANDBOX_MODEL_API_KEY',
]);

/** Native 运行时（OpenAI Agents SDK ChatCompletions）当前真实支持的协议 */
const RUNTIME_SUPPORTED_PROTOCOLS = new Set<ModelProviderProtocol>([
  'openai-compatible',
  'deepseek',
  'openai',
]);

export interface ModelAuditActor {
  userId: string;
  role: string;
}

function resolveEnvApiKey(envRef: string): string | null {
  const ref = envRef.trim();
  if (!ref || !ALLOWED_PROVIDER_ENV_REFS.has(ref)) return null;
  const val = process.env[ref]?.trim();
  return val && val.length > 0 ? val : null;
}

function assertValidEnvRef(envRef: string): void {
  const ref = envRef.trim();
  if (ref && !ALLOWED_PROVIDER_ENV_REFS.has(ref)) {
    throw new BadRequestException(
      `apiKeyEnvRef 必须在服务端白名单内：${[...ALLOWED_PROVIDER_ENV_REFS].join(', ')}`,
    );
  }
}

function normalizeModelsEndpoint(baseUrl: string, protocol: ModelProviderProtocol): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (protocol === 'anthropic') {
    return trimmed.endsWith('/v1') ? `${trimmed}/models` : `${trimmed}/v1/models`;
  }
  if (protocol === 'google') {
    return `${trimmed}/v1beta/models`;
  }
  return trimmed.endsWith('/v1') ? `${trimmed}/models` : `${trimmed}/v1/models`;
}

function normalizeChatEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/v1')
    ? `${trimmed}/chat/completions`
    : `${trimmed}/chat/completions`;
}

function buildProviderAuthHeaders(
  protocol: ModelProviderProtocol,
  secret: string,
): Record<string, string> {
  if (protocol === 'anthropic') {
    return { 'x-api-key': secret, 'anthropic-version': '2023-06-01' };
  }
  if (protocol === 'google') {
    return { 'x-goog-api-key': secret };
  }
  return { Authorization: `Bearer ${secret}` };
}

/** 兼容 OpenAI `data[].id`、Google `models[].name` 与 Anthropic `data[].id` 的发现响应 */
function parseDiscoveredModelIds(json: unknown): string[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { data?: unknown; models?: unknown };
  const list = Array.isArray(obj.data) ? obj.data : Array.isArray(obj.models) ? obj.models : [];
  const ids: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { id?: unknown; name?: unknown };
    const raw = typeof rec.id === 'string' ? rec.id : typeof rec.name === 'string' ? rec.name : '';
    const normalized = raw.startsWith('models/') ? raw.slice('models/'.length) : raw.trim();
    if (normalized) ids.push(normalized);
  }
  return ids;
}

function getBaseUrlHost(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

/** 根据协议与名称推断内置品牌 Logo，未匹配时保留空值使用通用图标 */
function inferProviderLogo(protocol: ModelProviderProtocol, name: string): string {
  const lower = name.trim().toLowerCase();
  if (protocol === 'deepseek' || lower.includes('deepseek')) return '/logos/providers/deepseek.svg';
  if (protocol === 'anthropic' || lower.includes('anthropic') || lower.includes('claude')) {
    return '/logos/providers/anthropic.svg';
  }
  if (protocol === 'google' || lower.includes('google') || lower.includes('gemini')) {
    return '/logos/providers/google.svg';
  }
  if (lower.includes('qwen') || lower.includes('dashscope') || lower.includes('通义')) {
    return '/logos/providers/qwen.svg';
  }
  if (protocol === 'openai' || lower === 'openai') return '/logos/providers/openai.svg';
  return '';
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
  constructor(
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
    @Optional() private readonly attachmentService?: AttachmentService,
  ) {}

  private toProviderDto(row: typeof modelProviders.$inferSelect): ModelProviderDto {
    const hasKey = Boolean(row.apiKeyEncrypted?.trim() || resolveEnvApiKey(row.apiKeyEnvRef));
    const health = row.status as ModelProviderDto['status'];
    return {
      id: row.id,
      name: row.name,
      protocol: row.protocol as ModelProviderProtocol,
      baseUrl: row.baseUrl,
      logo: row.logo ?? '',
      apiKeyEnvRef: row.apiKeyEnvRef,
      hasApiKey: hasKey,
      enabled: row.enabled,
      // 启用状态与连接健康分离：停用供应商对外统一展示 disabled，不覆盖已持久化的连接健康
      status: !row.enabled ? 'disabled' : health === 'disabled' ? 'untested' : health,
      lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
      lastError: row.lastError ?? null,
      assetKind: row.assetKind === 'system' ? 'system' : 'user',
    };
  }

  private async writeAudit(
    actor: ModelAuditActor | undefined,
    action: string,
    providerId: string | null,
    baseUrlHost: string | null,
    detail?: Record<string, unknown>,
  ): Promise<void> {
    if (!this.db) return;
    try {
      await this.db.insert(modelProviderAuditLogs).values({
        id: `audit_${crypto.randomBytes(8).toString('hex')}`,
        actorId: actor?.userId ?? 'system',
        actorRole: actor?.role ?? 'system',
        action,
        providerId,
        baseUrlHost,
        detailJson: detail ?? null,
      });
    } catch (err) {
      // 审计失败不阻断主流程，但必须留下可观测记录（绝不记录密钥）
      console.error(
        `[audit] model provider audit write failed action=${action} provider=${providerId ?? '-'}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  async listProviders(): Promise<{ mode: 'sandbox' | 'workbench'; providers: ModelProviderDto[] }> {
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench' || !this.db) {
      return { mode, providers: [] };
    }
    const rows = await this.db
      .select()
      .from(modelProviders)
      .orderBy(asc(modelProviders.createdAt));
    return { mode, providers: rows.map((r) => this.toProviderDto(r)) };
  }

  async createProvider(
    input: CreateModelProviderRequest,
    actor?: ModelAuditActor,
  ): Promise<ModelProviderDto> {
    if (!this.db) throw new Error('Database not available');
    let safeBaseUrl: string;
    try {
      safeBaseUrl = await validateSafeModelBaseUrl(input.baseUrl);
    } catch (err) {
      if (err instanceof ModelUrlSecurityError) {
        throw new BadRequestException(err.message);
      }
      throw err;
    }
    const envRef = (input.apiKeyEnvRef ?? '').trim();
    assertValidEnvRef(envRef);
    const encryptedKey = input.apiKey?.trim() ? encryptSecret(input.apiKey.trim()) : null;
    const requestedId = input.id?.trim();
    if (requestedId) {
      const [existingById] = await this.db
        .select({ id: modelProviders.id })
        .from(modelProviders)
        .where(eq(modelProviders.id, requestedId))
        .limit(1);
      if (existingById) throw new ConflictException(`模型供应商 ID「${requestedId}」已存在`);
    }
    const id = requestedId || `prov_${crypto.randomBytes(5).toString('hex')}`;
    const [row] = await this.db
      .insert(modelProviders)
      .values({
        id,
        name: input.name.trim(),
        protocol: input.protocol,
        baseUrl: safeBaseUrl,
        logo: input.logo?.trim() || inferProviderLogo(input.protocol, input.name),
        apiKeyEnvRef: envRef,
        apiKeyEncrypted: encryptedKey,
        enabled: input.enabled ?? true,
        status: 'untested',
        assetKind: input.assetKind ?? 'user',
      })
      .returning();
    await this.writeAudit(actor, 'provider.create', row!.id, getBaseUrlHost(safeBaseUrl), {
      protocol: input.protocol,
      hasApiKey: Boolean(encryptedKey || resolveEnvApiKey(envRef)),
      logo: row!.logo,
      assetKind: row!.assetKind,
    });
    return this.toProviderDto(row!);
  }

  async updateProvider(
    id: string,
    input: UpdateModelProviderRequest,
    actor?: ModelAuditActor,
  ): Promise<ModelProviderDto> {
    if (!this.db) throw new Error('Database not available');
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
    if (input.apiKeyEnvRef !== undefined) {
      assertValidEnvRef(input.apiKeyEnvRef);
    }
    const credentialChanged =
      (input.apiKey !== undefined && input.apiKey.trim() !== '') ||
      (input.apiKeyEnvRef !== undefined &&
        input.apiKeyEnvRef.trim() !== existing.apiKeyEnvRef);
    const endpointChanged =
      (safeBaseUrl !== undefined && safeBaseUrl !== existing.baseUrl) ||
      (input.protocol !== undefined && input.protocol !== existing.protocol);
    const resetHealth = credentialChanged || endpointChanged;

    const [row] = await this.db
      .update(modelProviders)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.protocol !== undefined ? { protocol: input.protocol } : {}),
        ...(safeBaseUrl !== undefined ? { baseUrl: safeBaseUrl } : {}),
        ...(input.logo !== undefined ? { logo: input.logo.trim() } : {}),
        ...(input.apiKeyEnvRef !== undefined ? { apiKeyEnvRef: input.apiKeyEnvRef.trim() } : {}),
        ...(input.apiKey !== undefined
          ? { apiKeyEncrypted: input.apiKey.trim() ? encryptSecret(input.apiKey.trim()) : null }
          : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(resetHealth
          ? { status: 'untested', lastTestedAt: null, lastError: null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(modelProviders.id, id))
      .returning();
    await this.writeAudit(
      actor,
      resetHealth ? 'provider.update.endpoint_or_credential' : 'provider.update',
      id,
      getBaseUrlHost(row!.baseUrl),
      {
        endpointChanged,
        credentialChanged,
        enabled: row!.enabled,
        logoChanged: input.logo !== undefined && row!.logo !== existing.logo,
      },
    );
    return this.toProviderDto(row!);
  }

  async deleteProvider(id: string, actor?: ModelAuditActor): Promise<{ ok: true }> {
    if (!this.db) throw new Error('Database not available');
    const [existing] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, id))
      .limit(1);
    if (!existing) throw new NotFoundException(`Provider ${id} not found`);
    if (existing.assetKind === 'system') {
      throw new ConflictException('系统内置模型供应商不可删除');
    }
    const systemModels = await this.db
      .select({ id: modelDefinitions.id })
      .from(modelDefinitions)
      .where(and(eq(modelDefinitions.providerId, id), eq(modelDefinitions.assetKind, 'system')));
    if (systemModels.length > 0) {
      throw new ConflictException('该供应商下仍包含系统内置模型，不可删除');
    }
    await this.db.delete(modelProviders).where(eq(modelProviders.id, id));
    await this.writeAudit(actor, 'provider.delete', id, getBaseUrlHost(existing.baseUrl));
    return { ok: true };
  }

  private resolveSecretForProviderRow(row: typeof modelProviders.$inferSelect): string | null {
    const decrypted = decryptSecret(row.apiKeyEncrypted);
    return decrypted || resolveEnvApiKey(row.apiKeyEnvRef);
  }

  async testProviderConnectivity(
    id: string,
    actor?: ModelAuditActor,
  ): Promise<{
    ok: boolean;
    provider: ModelProviderDto;
    discoveredCount?: number;
    message: string;
  }> {
    if (!this.db) throw new Error('Database not available');
    const [row] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Provider ${id} not found`);
    const host = getBaseUrlHost(row.baseUrl);

    if (!row.enabled) {
      await this.writeAudit(actor, 'provider.test.skipped_disabled', id, host);
      return {
        ok: false,
        provider: this.toProviderDto(row),
        message: '供应商已停用，启用后才能执行连接测试',
      };
    }

    const secret = this.resolveSecretForProviderRow(row);
    if (!secret) {
      // 凭证未配置属于凭证状态，不写入连接健康状态，避免混淆两类状态
      await this.writeAudit(actor, 'provider.test.missing_credential', id, host);
      return {
        ok: false,
        provider: this.toProviderDto(row),
        message: '未配置 API Key，请先在供应商配置中填写或设置服务端密钥环境变量',
      };
    }

    const now = new Date();
    const protocol = row.protocol as ModelProviderProtocol;
    try {
      const safeBaseUrl = await validateSafeModelBaseUrl(row.baseUrl);
      const endpoint = normalizeModelsEndpoint(safeBaseUrl, protocol);
      const safeFetch = createSafeModelFetch();
      const res = await safeFetch(endpoint, {
        headers: buildProviderAuthHeaders(protocol, secret),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        const errMsg = `HTTP ${res.status} ${res.statusText}`;
        const [updated] = await this.db
          .update(modelProviders)
          .set({ status: 'error', lastTestedAt: now, lastError: errMsg, updatedAt: now })
          .where(eq(modelProviders.id, id))
          .returning();
        await this.writeAudit(actor, 'provider.test.failed', id, host, { error: errMsg });
        return { ok: false, provider: this.toProviderDto(updated!), message: `连接失败：${errMsg}` };
      }
      const json: unknown = await res.json().catch(() => null);
      const count = parseDiscoveredModelIds(json).length;
      const [updated] = await this.db
        .update(modelProviders)
        .set({ status: 'connected', lastTestedAt: now, lastError: null, updatedAt: now })
        .where(eq(modelProviders.id, id))
        .returning();
      await this.writeAudit(actor, 'provider.test.connected', id, host, { discoveredCount: count });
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
      await this.writeAudit(actor, 'provider.test.error', id, host, { error: errMsg });
      return { ok: false, provider: this.toProviderDto(updated!), message: `请求异常：${errMsg}` };
    }
  }

  async syncProviderModels(
    id: string,
    actor?: ModelAuditActor,
  ): Promise<{
    ok: boolean;
    syncedCount: number;
    models: ModelDefinitionDto[];
    message: string;
  }> {
    if (!this.db) throw new Error('Database not available');
    const [row] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Provider ${id} not found`);
    const host = getBaseUrlHost(row.baseUrl);

    if (!row.enabled) {
      return {
        ok: false,
        syncedCount: 0,
        models: [],
        message: '供应商已停用，启用后才能拉取模型列表',
      };
    }

    const secret = this.resolveSecretForProviderRow(row);
    if (!secret) {
      return {
        ok: false,
        syncedCount: 0,
        models: [],
        message: '未配置 API Key，无法拉取模型列表',
      };
    }

    const protocol = row.protocol as ModelProviderProtocol;
    try {
      const safeBaseUrl = await validateSafeModelBaseUrl(row.baseUrl);
      const endpoint = normalizeModelsEndpoint(safeBaseUrl, protocol);
      const safeFetch = createSafeModelFetch();
      const res = await safeFetch(endpoint, {
        headers: buildProviderAuthHeaders(protocol, secret),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        await this.writeAudit(actor, 'provider.sync.failed', id, host, {
          error: `HTTP ${res.status}`,
        });
        return {
          ok: false,
          syncedCount: 0,
          models: [],
          message: `模型发现接口返回 HTTP ${res.status}`,
        };
      }
      const json: unknown = await res.json().catch(() => null);
      const modelIds = parseDiscoveredModelIds(json);
      let syncedCount = 0;
      for (const modelId of modelIds) {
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
            assetKind: 'user',
          })
          .onConflictDoNothing();
        syncedCount++;
      }
      await this.db
        .update(modelProviders)
        .set({ status: 'connected', lastTestedAt: new Date(), lastError: null, updatedAt: new Date() })
        .where(eq(modelProviders.id, id));
      await this.writeAudit(actor, 'provider.sync.success', id, host, {
        syncedCount,
        discoveredCount: modelIds.length,
      });
      const { models } = await this.listModels(true);
      return {
        ok: true,
        syncedCount,
        models: models.filter((m) => m.providerId === row.id),
        message: `已拉取并同步 ${syncedCount} 个模型`,
      };
    } catch (err) {
      await this.writeAudit(actor, 'provider.sync.error', id, host, {
        error: err instanceof Error ? err.message : String(err),
      });
      return {
        ok: false,
        syncedCount: 0,
        models: [],
        message: `同步失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * 统一获取当前运行环境可用模型列表：
   * - Native（sandbox）模式读取数据库注册表；
   * - Workbench 外部模式不伪造模型目录，返回空列表，由能力驱动界面隐藏模型管理入口。
   * 严禁向前端暴露任何 API Key 或内部凭证。
   */
  async listModels(includeDisabled = false): Promise<{
    mode: 'sandbox' | 'workbench';
    models: ModelDefinitionDto[];
  }> {
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench') {
      return { mode: 'workbench', models: [] };
    }

    if (!this.db) {
      // 无数据库时返回空列表，由调用方/页面展示 Empty State；禁止回退到硬编码示例模型目录。
      return { mode: 'sandbox', models: [] };
    }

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
        modelId: r.modelId,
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
        assetKind: r.assetKind === 'system' ? 'system' : 'user',
      });
    }

    return { mode: 'sandbox', models };
  }

  async createModel(
    input: CreateModelDefinitionRequest,
    actor?: ModelAuditActor,
  ): Promise<ModelDefinitionDto> {
    if (!this.db) throw new Error('Database not available');
    const [prov] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, input.providerId))
      .limit(1);
    if (!prov) throw new NotFoundException(`Provider ${input.providerId} not found`);

    const cleanModelId = input.modelId.trim();
    const requestedId = input.id?.trim();
    let pkId: string;
    if (requestedId) {
      const [existingById] = await this.db
        .select({ id: modelDefinitions.id })
        .from(modelDefinitions)
        .where(eq(modelDefinitions.id, requestedId))
        .limit(1);
      if (existingById) throw new ConflictException(`模型定义 ID「${requestedId}」已存在`);
      pkId = requestedId;
    } else {
      const [existingId] = await this.db
        .select({ id: modelDefinitions.id })
        .from(modelDefinitions)
        .where(eq(modelDefinitions.id, cleanModelId))
        .limit(1);
      pkId = existingId ? `${input.providerId}:${cleanModelId}` : cleanModelId;
    }

    if (input.isDefault) {
      await this.db.update(modelDefinitions).set({ isDefault: false });
    }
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
        assetKind: input.assetKind ?? 'user',
      })
      .returning();
    await this.writeAudit(actor, 'model.create', prov.id, getBaseUrlHost(prov.baseUrl), {
      modelDefinitionId: row!.id,
      modelId: cleanModelId,
      assetKind: row!.assetKind,
    });
    const { models } = await this.listModels(true);
    return models.find((m) => m.id === row!.id)!;
  }

  async updateModel(
    id: string,
    input: UpdateModelDefinitionRequest,
    actor?: ModelAuditActor,
  ): Promise<ModelDefinitionDto> {
    if (!this.db) throw new Error('Database not available');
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
        ...(input.modelId !== undefined ? { modelId: input.modelId.trim() } : {}),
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
    await this.writeAudit(actor, 'model.update', existing.providerId, null, {
      modelDefinitionId: id,
      enabled: input.enabled,
      isDefault: input.isDefault,
    });
    const { models } = await this.listModels(true);
    return models.find((m) => m.id === id)!;
  }

  async deleteModel(id: string, actor?: ModelAuditActor): Promise<{ ok: true }> {
    if (!this.db) throw new Error('Database not available');
    const [existing] = await this.db
      .select()
      .from(modelDefinitions)
      .where(eq(modelDefinitions.id, id))
      .limit(1);
    if (!existing) throw new NotFoundException(`Model ${id} not found`);
    if (existing.assetKind === 'system') {
      throw new ConflictException('系统内置模型资产不可删除');
    }
    await this.db.delete(modelDefinitions).where(eq(modelDefinitions.id, id));
    await this.writeAudit(actor, 'model.delete', existing.providerId, null, {
      modelDefinitionId: id,
    });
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
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench') {
      return {
        ok: false,
        modelId,
        source: 'workbench',
        message: '当前外部 Provider 未提供模型发现与模型管理能力',
      };
    }
    const model = await this.getModel(modelId);
    if (!model) {
      return {
        ok: false,
        modelId,
        source: mode,
        message: `未在模型注册表中找到模型 ${modelId}`,
      };
    }
    if (!model.enabled) {
      return { ok: false, modelId, source: 'sandbox', message: `${model.name} 已停用` };
    }
    if (!model.configured) {
      return {
        ok: false,
        modelId,
        source: 'sandbox',
        message: `${model.name} 所属供应商尚未配置 API Key`,
      };
    }
    const resolved = await this.resolveRuntimeModel({ modelId }).catch(() => null);
    if (!resolved) {
      return { ok: false, modelId, source: 'sandbox', message: `${model.name} 运行时配置解析失败` };
    }
    return {
      ok: true,
      modelId,
      source: 'sandbox',
      message: `${model.name} 配置与运行时解析就绪`,
    };
  }

  /**
   * 统一运行时模型解析入口：Chat 主 Agent、Native Agent、Workflow Agent 与 Playground
   * 全部基于 model_providers/model_definitions 注册表解析，配置修改后无需重启即时生效。
   */
  async resolveRuntimeModel(modelOptions?: ModelRuntimeOptionsDto): Promise<{
    modelId: string;
    providerId: string;
    providerName: string;
    protocol: ModelProviderProtocol;
    baseUrl: string;
    apiKey: string;
    capabilities: ModelDefinitionDto['capabilities'];
    reasoningEffort?: 'low' | 'medium' | 'high';
    enableVision: boolean;
    temperature?: number;
    maxTokens?: number;
  } | null> {
    if (!this.db) return null;
    const { models } = await this.listModels(false);
    const requestedId = modelOptions?.modelId?.trim();
    const eligible = models.filter((m) => m.configured);
    const target =
      (requestedId ? eligible.find((m) => m.id === requestedId) : undefined) ??
      (requestedId ? undefined : eligible.find((m) => m.isDefault) ?? eligible[0]);
    if (!target) return null;

    const [prov] = await this.db
      .select()
      .from(modelProviders)
      .where(eq(modelProviders.id, target.providerId))
      .limit(1);
    if (!prov || !prov.enabled) return null;

    const apiKey = this.resolveSecretForProviderRow(prov);
    if (!apiKey) return null;

    const protocol = prov.protocol as ModelProviderProtocol;
    if (!RUNTIME_SUPPORTED_PROTOCOLS.has(protocol)) {
      throw new Error(
        `模型供应商协议 ${protocol} 暂不支持 Native 运行时执行（当前支持 OpenAI 兼容协议）`,
      );
    }

    const safeBaseUrl = await validateSafeModelBaseUrl(prov.baseUrl);
    const [defRow] = await this.db
      .select({ modelId: modelDefinitions.modelId })
      .from(modelDefinitions)
      .where(eq(modelDefinitions.id, target.id))
      .limit(1);

    const defaultParams = target.defaultParams ?? {};
    return {
      modelId: defRow?.modelId ?? target.modelId,
      providerId: prov.id,
      providerName: prov.name,
      protocol,
      baseUrl: safeBaseUrl,
      apiKey,
      capabilities: target.capabilities,
      ...(target.capabilities.reasoning
        ? {
            reasoningEffort:
              modelOptions?.reasoningEffort ?? defaultParams.reasoningEffort ?? 'medium',
          }
        : {}),
      enableVision: Boolean(target.capabilities.vision) && modelOptions?.enableVision !== false,
      ...(typeof defaultParams.temperature === 'number'
        ? { temperature: defaultParams.temperature }
        : {}),
      ...(typeof defaultParams.maxTokens === 'number'
        ? { maxTokens: defaultParams.maxTokens }
        : {}),
    };
  }

  async runPlayground(
    input: ModelPlaygroundRequest,
    actor?: ModelAuditActor,
  ): Promise<ModelPlaygroundResponse> {
    const startedAt = Date.now();
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench') {
      return {
        ok: false,
        modelId: input.modelId,
        providerName: 'unknown',
        content: '',
        ttftMs: null,
        durationMs: Date.now() - startedAt,
        usage: null,
        error: '当前外部 Provider 未提供模型管理能力',
      };
    }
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

    // 模型配置完全来自数据库注册表，不再读取模型供应商环境变量作为运行时配置来源
    const resolved = await this.resolveRuntimeModel({ modelId: model.id }).catch((err) => {
      return { error: err instanceof Error ? err.message : String(err) } as const;
    });
    if (!resolved || 'error' in resolved) {
      return {
        ok: false,
        modelId: model.id,
        providerName: model.providerName,
        content: '',
        ttftMs: null,
        durationMs: Date.now() - startedAt,
        usage: null,
        error:
          resolved && 'error' in resolved
            ? resolved.error
            : `模型 ${model.name} 不可用：请检查供应商启用状态、API Key 凭证与默认模型配置`,
      };
    }
    const secret = resolved.apiKey;
    let safeBaseUrl: string;
    try {
      safeBaseUrl = await validateSafeModelBaseUrl(resolved.baseUrl);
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
          model: resolved.modelId,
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
