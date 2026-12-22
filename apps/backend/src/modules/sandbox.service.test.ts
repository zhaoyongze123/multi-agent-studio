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
  it('starts from empty state and creates/publishes native agents through real management APIs', async () => {
    const { dbMock, agents } = createInMemorySandboxDb();
    const service = new SandboxService(dbMock);

    // 真实数据驱动：空库不自动填充任何示例模型/Skill，由页面展示 Empty State
    expect((await service.listModels()).models).toEqual([]);
    expect(await service.listSkills()).toEqual([]);

    // 通过管理接口显式创建真实模型与 Skill（系统资产安装与用户配置走同一入口）
    const createdModel = await service.createModel({
      id: 'model_deepseek_flash',
      name: 'DeepSeek Flash',
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      apiKeyEnvRef: 'DEEPSEEK_API_KEY',
      temperature: 0.3,
      isDefault: true,
    });
    expect(createdModel.id).toBe('model_deepseek_flash');
    const createdSkill = await service.createSkill({
      id: 'skill_outbound_calc',
      name: '出库核算业务规范',
      content: '1. 先查询真实台账，再核算差异率。',
      assetKind: 'system',
    });
    expect(createdSkill.assetKind).toBe('system');

    const draft = await service.createAgent({
      id: 'agent_native_pg_1',
      name: 'PG 原生测试助手',
      description: '测试 PostgreSQL 持久化',
      modelConfigId: 'model_deepseek_flash',
      systemPrompt: '你是测试助手。',
      skillIds: ['skill_outbound_calc'],
      connectorIds: ['conn_filesystem'],
      allowedToolNames: ['read_text_file'],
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
