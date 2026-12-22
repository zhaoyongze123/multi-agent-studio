import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioDb } from '../db/client.js';
import { modelDefinitions, modelProviders } from '../db/schema.js';
import { ModelsService } from './models.service.js';

function createInMemoryModelsDb() {
  const providers = new Map<string, Record<string, unknown>>();
  const models = new Map<string, Record<string, unknown>>();
  const tableMap = (table: unknown) =>
    table === modelProviders ? providers : table === modelDefinitions ? models : new Map();

  const dbMock = {
    select: vi.fn().mockImplementation(() => ({
      from: (table: unknown) => {
        const rows = Array.from(tableMap(table).values());
        return {
          limit: async (n: number) => rows.slice(0, n),
          orderBy: async () => rows,
          where: () => ({
            limit: async (n: number) => rows.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }),
          then: (resolve: (val: unknown[]) => void) => resolve(rows),
        };
      },
    })),
    insert: vi.fn().mockImplementation((table: unknown) => ({
      values: (val: Record<string, unknown>) => {
        const map = tableMap(table);
        return {
          onConflictDoNothing: async () => {
            if (!map.has(String(val.id))) map.set(String(val.id), val);
            return [val];
          },
        };
      },
    })),
    update: vi.fn().mockImplementation(() => ({
      set: () => ({ where: async () => [] }),
    })),
    delete: vi.fn().mockImplementation(() => ({ where: async () => [] })),
  } as unknown as StudioDb;

  return { dbMock, providers, models };
}

describe('ModelsService', () => {
  const prevMode = process.env.AGENT_PROVIDER;

  afterEach(() => {
    if (prevMode === undefined) delete process.env.AGENT_PROVIDER;
    else process.env.AGENT_PROVIDER = prevMode;
  });

  it('seeds only default provider templates and never auto-inserts demo model catalog', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const { dbMock, providers, models } = createInMemoryModelsDb();
    const service = new ModelsService(dbMock);

    const provRes = await service.listProviders();
    const res = await service.listModels();
    expect(res.mode).toBe('sandbox');
    expect(provRes.providers.length).toBe(3);
    expect(providers.size).toBe(3);
    // 真实数据驱动：空库不自动填充示例模型，页面应展示 Empty State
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

  it('lists workbench model cleanly when in workbench mode', async () => {
    process.env.AGENT_PROVIDER = 'workbench';
    const service = new ModelsService();
    const res = await service.listModels();
    expect(res.mode).toBe('workbench');
    expect(res.models.length).toBe(1);
    expect(JSON.stringify(res)).not.toContain('apiKeyEncrypted');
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
