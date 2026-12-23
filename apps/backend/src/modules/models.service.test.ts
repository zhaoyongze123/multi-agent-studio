import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioDb } from '../db/client.js';
import {
  modelDefinitions,
  modelProviderAuditLogs,
  modelProviders,
} from '../db/schema.js';
import { decryptSecret } from '../common/secret-cipher.js';
import { ModelsService } from './models.service.js';
import { NativeModelAdapter } from '../runtime/agent/native/model-adapter.js';

/**
 * 内存数据库桩：单表顺序扫描 + 写入返回，用于验证注册表 CRUD、加密与默认模型切换语义。
 */
function createInMemoryModelsDb() {
  const providers = new Map<string, Record<string, unknown>>();
  const models = new Map<string, Record<string, unknown>>();
  const auditLogs = new Map<string, Record<string, unknown>>();
  const tableMap = (table: unknown) => {
    if (table === modelProviders) return providers;
    if (table === modelDefinitions) return models;
    if (table === modelProviderAuditLogs) return auditLogs;
    return new Map<string, Record<string, unknown>>();
  };

  /** 从 Drizzle 条件对象中提取等值列值对（本测试仅使用 eq / and(eq, eq)） */
  const collectConditions = (node: unknown, out: Array<[string, unknown]> = []) => {
    if (!node || typeof node !== 'object') return out;
    const chunks = (node as { queryChunks?: unknown[] }).queryChunks;
    if (!Array.isArray(chunks)) return out;
    let pendingColumn: string | null = null;
    for (const chunk of chunks) {
      if (chunk && typeof chunk === 'object') {
        const rec = chunk as { name?: string; table?: unknown; value?: unknown };
        if (typeof rec.name === 'string' && rec.table !== undefined) {
          pendingColumn = rec.name;
          continue;
        }
        if (pendingColumn && 'value' in rec && !Array.isArray(rec.value)) {
          out.push([pendingColumn, rec.value]);
          pendingColumn = null;
          continue;
        }
        collectConditions(chunk, out);
      }
    }
    return out;
  };
  const matches = (row: Record<string, unknown>, condition: unknown) => {
    const pairs = collectConditions(condition);
    if (pairs.length === 0) return true;
    return pairs.every(([column, value]) => row[column] === value);
  };

  const dbMock = {
    select: vi.fn().mockImplementation(() => ({
      from: (table: unknown) => {
        const rows = Array.from(tableMap(table).values());
        return {
          limit: async (n: number) => rows.slice(0, n),
          orderBy: async () => rows,
          where: (condition?: unknown) => {
            const filtered = rows.filter((r) => matches(r, condition));
            return {
              limit: async (n: number) => filtered.slice(0, n),
              then: (resolve: (val: unknown[]) => void) => resolve(filtered),
            };
          },
          then: (resolve: (val: unknown[]) => void) => resolve(rows),
        };
      },
    })),
    insert: vi.fn().mockImplementation((table: unknown) => ({
      values: (val: Record<string, unknown>) => {
        const map = tableMap(table);
        const save = () => {
          map.set(String(val.id), val);
          return [val];
        };
        return {
          returning: async () => save(),
          onConflictDoNothing: async () => {
            if (!map.has(String(val.id))) map.set(String(val.id), val);
            return [val];
          },
          then: (resolve: (v: unknown[]) => void) => resolve(save()),
        };
      },
    })),
    update: vi.fn().mockImplementation((table: unknown) => ({
      set: (val: Record<string, unknown>) => {
        const apply = (condition?: unknown) => {
          const map = tableMap(table);
          const updated: Record<string, unknown>[] = [];
          for (const [key, row] of map.entries()) {
            if (!matches(row, condition)) continue;
            const next = { ...row, ...val };
            map.set(key, next);
            updated.push(next);
          }
          return updated;
        };
        return {
          where: (condition?: unknown) => {
            const updated = apply(condition);
            return {
              returning: async () => updated,
              then: (resolve: (v: unknown[]) => void) => resolve(updated),
            };
          },
          returning: async () => apply(),
          then: (resolve: (v: unknown[]) => void) => resolve(apply()),
        };
      },
    })),
    delete: vi.fn().mockImplementation((table: unknown) => ({
      where: async (condition?: unknown) => {
        const map = tableMap(table);
        for (const [key, row] of Array.from(map.entries())) {
          if (matches(row, condition)) map.delete(key);
        }
        return [];
      },
    })),
  } as unknown as StudioDb;

  return { dbMock, providers, models, auditLogs };
}

describe('ModelsService', () => {
  const prevMode = process.env.AGENT_PROVIDER;
  const prevLocalMock = process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
  const prevDeepSeekKey = process.env.DEEPSEEK_API_KEY;

  afterEach(() => {
    if (prevMode === undefined) delete process.env.AGENT_PROVIDER;
    else process.env.AGENT_PROVIDER = prevMode;
    if (prevLocalMock === undefined) delete process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    else process.env.ALLOW_LOCAL_MOCK_LLM_URLS = prevLocalMock;
    if (prevDeepSeekKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = prevDeepSeekKey;
  });

  it('never auto-inserts default providers or demo models on read', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const { dbMock, providers, models } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);

    const provRes = await service.listProviders();
    const res = await service.listModels();
    expect(res.mode).toBe('sandbox');
    expect(provRes.providers).toEqual([]);
    expect(providers.size).toBe(0);
    expect(res.models).toEqual([]);
    expect(models.size).toBe(0);

    const serialized = JSON.stringify({ res, provRes });
    expect(serialized).not.toContain('apiKeyEncrypted');
    expect(serialized).not.toContain('sk-');
  });

  it('returns empty model list when sandbox has no database instead of hardcoded catalog', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const service = new ModelsService();
    const res = await service.listModels();
    expect(res.mode).toBe('sandbox');
    expect(res.models).toEqual([]);
  });

  it('returns empty model list in workbench mode (no fabricated provider-managed models)', async () => {
    process.env.AGENT_PROVIDER = 'workbench';
    const service = new ModelsService();
    const res = await service.listModels();
    expect(res.mode).toBe('workbench');
    expect(res.models).toEqual([]);
  });

  it('encrypts provider apiKey server-side and never returns plaintext in DTO', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const { dbMock, providers, auditLogs } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);
    const provider = await service.createProvider(
      {
        name: 'DeepSeek',
        protocol: 'deepseek',
        baseUrl: 'https://api.deepseek.com',
        apiKeyEnvRef: '',
        apiKey: 'sk-test-secret-value',
        enabled: true,
        assetKind: 'user',
      },
      { userId: 'user_admin', role: 'admin' },
    );
    expect(provider.hasApiKey).toBe(true);
    expect(provider.status).toBe('untested');
    expect(JSON.stringify(provider)).not.toContain('sk-test-secret-value');
    expect(JSON.stringify(provider)).not.toContain('enc:v1:');
    const stored = providers.get(provider.id)!;
    expect(String(stored.apiKeyEncrypted)).toMatch(/^enc:v1:/);
    expect(decryptSecret(String(stored.apiKeyEncrypted))).toBe('sk-test-secret-value');
    // 审计日志只记录动作与主机，不记录密钥
    const audit = JSON.stringify(Array.from(auditLogs.values()));
    expect(audit).toContain('provider.create');
    expect(audit).not.toContain('sk-test-secret-value');
  });

  it('rejects SSRF baseUrl and non-whitelisted env refs', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    delete process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    const { dbMock } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);
    await expect(
      service.createProvider({
        name: 'Local',
        protocol: 'openai-compatible',
        baseUrl: 'http://127.0.0.1:8080/v1',
        apiKeyEnvRef: '',
        assetKind: 'user',
      }),
    ).rejects.toThrow(/https|内网|回环|私有/i);
    await expect(
      service.createProvider({
        name: 'BadRef',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.deepseek.com',
        apiKeyEnvRef: 'DATABASE_URL',
        assetKind: 'user',
      }),
    ).rejects.toThrow(/白名单/);
  });

  it('creates provider and models, switches default model and keeps modelId distinct from definition id', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const { dbMock } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);
    const provider = await service.createProvider({
      name: 'DeepSeek',
      protocol: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      apiKeyEnvRef: '',
      apiKey: 'sk-test-secret-value',
      enabled: true,
      assetKind: 'user',
    });

    const first = await service.createModel({
      id: 'model_deepseek_chat',
      providerId: provider.id,
      modelId: 'deepseek-chat',
      name: 'DeepSeek Chat',
      brand: 'deepseek',
      contextWindow: 65536,
      capabilities: { vision: false, tools: true, reasoning: false, structuredOutput: true },
      defaultParams: { temperature: 0.2 },
      enabled: true,
      isDefault: true,
      assetKind: 'user',
    });
    expect(first.modelId).toBe('deepseek-chat');
    expect(first.configured).toBe(true);
    expect(first.isDefault).toBe(true);

    const second = await service.createModel({
      providerId: provider.id,
      modelId: 'deepseek-reasoner',
      name: 'DeepSeek Reasoner',
      brand: 'deepseek',
      contextWindow: 65536,
      capabilities: { vision: false, tools: true, reasoning: true, structuredOutput: true },
      defaultParams: { temperature: 0.1, maxTokens: 4096 },
      enabled: true,
      isDefault: false,
      assetKind: 'user',
    });

    const switched = await service.updateModel(second.id, { isDefault: true });
    expect(switched.isDefault).toBe(true);
    const list = await service.listModels(true);
    expect(list.models.find((m) => m.id === first.id)?.isDefault).toBe(false);

    // 统一运行时解析入口：返回供应商侧真实 modelId、解密后的密钥与默认参数
    const resolved = await service.resolveRuntimeModel();
    expect(resolved?.modelId).toBe('deepseek-reasoner');
    expect(resolved?.apiKey).toBe('sk-test-secret-value');
    expect(resolved?.baseUrl).toBe('https://api.deepseek.com');
    expect(resolved?.temperature).toBe(0.1);
    expect(resolved?.maxTokens).toBe(4096);
  });

  it('protects system model assets from deletion', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const { dbMock } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);
    const provider = await service.createProvider({
      name: 'DeepSeek',
      protocol: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      apiKeyEnvRef: '',
      apiKey: 'sk-test-secret-value',
      assetKind: 'system',
    });
    const model = await service.createModel({
      id: 'model_deepseek_chat',
      providerId: provider.id,
      modelId: 'deepseek-chat',
      name: 'DeepSeek Chat',
      brand: 'deepseek',
      contextWindow: 65536,
      capabilities: { vision: false, tools: true, reasoning: false, structuredOutput: true },
      enabled: true,
      isDefault: true,
      assetKind: 'system',
    });
    expect(model.assetKind).toBe('system');
    await expect(service.deleteModel(model.id)).rejects.toThrow(/系统内置/);
    await expect(service.deleteProvider(provider.id)).rejects.toThrow(/系统内置/);
  });

  it('does not fall back to provider environment variables for runtime config', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    process.env.DEEPSEEK_API_KEY = 'sk-env-only-key';
    const { dbMock } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);
    expect(await service.resolveRuntimeModel()).toBeNull();
    expect(() => new NativeModelAdapter().resolveModel()).toThrow(/未解析到可用的模型配置/);
  });

  it('returns clear error when running playground for unknown model', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const { dbMock } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);
    const res = await service.runPlayground({
      modelId: 'non-existent-model',
      prompt: 'hi',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('non-existent-model');
  });
});
