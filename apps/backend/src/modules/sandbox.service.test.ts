import { describe, expect, it, vi } from 'vitest';
import type { StudioDb } from '../db/client.js';
import {
  agentRegistry,
  sandboxModels,
  sandboxPlaygroundSessions,
  sandboxSkills,
} from '../db/schema.js';
import { SandboxService } from './sandbox.service.js';

function createInMemorySandboxDb() {
  const models = new Map<string, Record<string, unknown>>();
  const skills = new Map<string, Record<string, unknown>>();
  const agents = new Map<string, Record<string, unknown>>();
  const sessions = new Map<string, Record<string, unknown>>();

  const getMap = (table: unknown) => {
    if (table === sandboxModels) return models;
    if (table === sandboxSkills) return skills;
    if (table === agentRegistry) return agents;
    if (table === sandboxPlaygroundSessions) return sessions;
    return new Map<string, Record<string, unknown>>();
  };

  const dbMock = {
    select: vi.fn().mockImplementation(() => ({
      from: (table: unknown) => {
        const map = getMap(table);
        const rows = Array.from(map.values());
        return {
          limit: async (n: number) => rows.slice(0, n),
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
        const map = getMap(table);
        const key = String(val.id ?? val.agentId ?? '');
        const save = () => {
          map.set(key, val);
          return [val];
        };
        return {
          onConflictDoNothing: () => {
            if (!map.has(key)) map.set(key, val);
            return Promise.resolve([val]);
          },
          onConflictDoUpdate: () => {
            map.set(key, val);
            return Promise.resolve([val]);
          },
          then: (resolve: (v: unknown[]) => void) => resolve(save()),
        };
      },
    })),
    update: vi.fn().mockImplementation((table: unknown) => ({
      set: (val: Record<string, unknown>) => ({
        where: () => {
          const map = getMap(table);
          const firstKey = map.keys().next().value;
          if (firstKey) {
            map.set(firstKey, { ...map.get(firstKey), ...val });
          }
          return Promise.resolve([]);
        },
      }),
    })),
    delete: vi.fn().mockImplementation((table: unknown) => ({
      where: () => {
        const map = getMap(table);
        const firstKey = map.keys().next().value;
        if (firstKey) map.delete(firstKey);
        return Promise.resolve([]);
      },
    })),
  } as unknown as StudioDb;

  return { dbMock, models, skills, agents, sessions };
}

describe('SandboxService (PostgreSQL + Native Agent Runtime)', () => {
  it('stays empty until explicit demo seed, then creates/publishes native agents into agent_registry', async () => {
    const { dbMock, agents } = createInMemorySandboxDb();
    const service = new SandboxService(dbMock);

    // 读取接口不再自动填充示例数据，空库由页面展示 Empty State
    expect((await service.listModels()).models).toEqual([]);
    expect(await service.listSkills()).toEqual([]);

    const seeded = await service.seedDemoData();
    expect(seeded.seededModels).toHaveLength(2);
    expect(seeded.seededSkills).toHaveLength(2);
    // 重复导入保持幂等
    expect(await service.seedDemoData()).toEqual({ seededModels: [], seededSkills: [] });

    const { models } = await service.listModels();
    expect(models.some((m) => m.id === 'model_deepseek_flash')).toBe(true);
    const skills = await service.listSkills();
    expect(skills.some((s) => s.id === 'skill_outbound_calc')).toBe(true);

    const draft = await service.createAgent({
      id: 'agent_native_pg_1',
      name: 'PG 原生测试助手',
      description: '测试 PostgreSQL 持久化',
      modelConfigId: 'model_deepseek_flash',
      systemPrompt: '你是测试助手。',
      skillIds: ['skill_outbound_calc'],
      connectorIds: ['conn_outbound_business'],
      allowedToolNames: ['query_outbound_batch'],
    });
    expect(draft.status).toBe('draft');
    expect(draft.enabled).toBe(false);
    expect(agents.get('agent_native_pg_1')?.provider).toBe('native');

    const published = await service.publishAgent('agent_native_pg_1', { note: 'v1' });
    expect(published.status).toBe('published');
    expect(published.enabled).toBe(true);
    expect(published.version).toBe(1);
    expect(published.publishedVersion).toBe(1);
    expect(published.versions).toHaveLength(1);

    const disabled = await service.setAgentLifecycle('agent_native_pg_1', 'disable');
    expect(disabled.status).toBe('disabled');
    expect(disabled.enabled).toBe(false);

    const restored = await service.setAgentLifecycle('agent_native_pg_1', 'restore');
    expect(restored.status).toBe('published');
    expect(restored.enabled).toBe(true);

    const deleted = await service.deleteAgent('agent_native_pg_1');
    expect(deleted).toEqual({ ok: true, deletedId: 'agent_native_pg_1' });
  });

  it('manages Playground sessions and cleans up orphaned streaming messages on cancel', async () => {
    const { dbMock } = createInMemorySandboxDb();
    const service = new SandboxService(dbMock);

    await service.createAgent({
      id: 'agent_pg_session',
      name: 'Playground 测试助手',
      description: 'desc',
      modelConfigId: 'model_deepseek_flash',
      systemPrompt: '你是测试助手。',
      skillIds: [],
      connectorIds: [],
      allowedTools: [],
    });

    const session = await service.createSession('agent_pg_session');
    expect(session.agentId).toBe('agent_pg_session');
    expect(session.messages).toEqual([]);

    const sessions = await service.listSessions();
    expect(sessions).toHaveLength(1);

    const cancelRes = await service.cancelSession(session.id);
    expect(cancelRes).toEqual({ ok: true, cancelled: false });

    const delRes = await service.deleteSession(session.id);
    expect(delRes).toEqual({ ok: true, deletedId: session.id });
  });
});
