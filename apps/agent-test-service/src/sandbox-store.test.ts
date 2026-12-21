import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SandboxConfigStore, SandboxStoreError } from './sandbox-store.js';

const tempDirs: string[] = [];

function createTempConfigPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mas-sandbox-store-'));
  tempDirs.push(dir);
  return path.join(dir, 'config.json');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('SandboxConfigStore', () => {
  it('persists models, skills, and agents atomically and restores across restart', async () => {
    const filePath = createTempConfigPath();
    process.env.ALLOW_LOCAL_MOCK_LLM_URLS = 'true';
    try {
      const store1 = new SandboxConfigStore({
        filePath,
        env: { DEEPSEEK_API_KEY: 'test-secret-do-not-leak' },
      });

      const model = await store1.createModel({
        id: 'model_custom_flash',
        name: '自定义 Flash 模型',
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        apiKeyEnvRef: 'DEEPSEEK_API_KEY',
        temperature: 0.25,
      });
      expect(model.apiKeyConfigured).toBe(true);
      expect(JSON.stringify(model)).not.toContain('test-secret-do-not-leak');

      const skill = await store1.createSkill({
        id: 'skill_custom_audit',
        name: '专项审计规范',
        version: 'v2',
        description: '测试规范',
        content: '- 差异超过 1% 必须标注原因',
      });

      const agent = await store1.createAgent({
        id: 'agent_custom_auditor',
        name: '专项审计 Agent',
        description: '验证配置持久化恢复',
        modelConfigId: model.id,
        systemPrompt: '你是专项审计专家。',
        skillIds: [skill.id],
        connectorIds: ['conn_outbound_business'],
        allowedToolNames: ['query_outbound_batch', 'check_outbound_policy'],
      });
      expect(agent.id).toBe('agent_custom_auditor');

      // Ensure raw config file NEVER contains secret values and has valid schemaVersion
      const rawDisk = fs.readFileSync(filePath, 'utf8');
      expect(rawDisk).not.toContain('test-secret-do-not-leak');
      expect(JSON.parse(rawDisk).schemaVersion).toBe(1);

      // Simulate process restart by instantiating a brand new store from the same file
      const store2 = new SandboxConfigStore({
        filePath,
        env: { DEEPSEEK_API_KEY: 'test-secret-do-not-leak' },
      });
      expect(store2.getModel('model_custom_flash').model).toBe('deepseek-flash');
      expect(store2.listSkills().some((s) => s.id === 'skill_custom_audit')).toBe(true);
      expect(store2.getAgent('agent_custom_auditor').allowedToolNames).toEqual([
        'query_outbound_batch',
        'check_outbound_policy',
      ]);
    } finally {
      delete process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    }
  });

  it('rejects disallowed apiKeyEnvRef and protects concurrent writes without corruption', async () => {
    const filePath = createTempConfigPath();
    process.env.ALLOW_LOCAL_MOCK_LLM_URLS = 'true';
    try {
      const store = new SandboxConfigStore({ filePath, env: {} });

      await expect(
        store.createModel({
          name: 'Bad Env Ref',
          baseUrl: 'https://api.deepseek.com',
          model: 'deepseek-flash',
          apiKeyEnvRef: 'DATABASE_URL',
        }),
      ).rejects.toThrow(SandboxStoreError);

      // Fire 8 concurrent skill creations and confirm atomic serialization keeps JSON intact
      await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          store.createSkill({
            id: `skill_concurrent_${idx}`,
            name: `并发技能 ${idx}`,
            version: 'v1',
            content: `规则内容 ${idx}`,
          }),
        ),
      );

      const reloaded = new SandboxConfigStore({ filePath, env: {} });
      for (let i = 0; i < 8; i++) {
        expect(reloaded.listSkills().some((s) => s.id === `skill_concurrent_${i}`)).toBe(true);
      }
    } finally {
      delete process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    }
  });

  it('enforces 409 delete protection and isolates captured execution snapshots from mid-run edits', async () => {
    const store = new SandboxConfigStore({ env: {} });
    const snapshot = store.captureExecutionSnapshot('sdk-outbound-analysis-agent');
    expect(snapshot.loadedSkills.length).toBe(1);
    expect(snapshot.composedInstructions).toContain('出库核算业务规范');
    expect(snapshot.authorizedTools.map((t) => t.name)).toContain('query_outbound_batch');

    // Cannot delete referenced model or skill
    await expect(store.deleteModel('model_deepseek_flash')).rejects.toMatchObject({ status: 409 });
    await expect(store.deleteSkill('skill_outbound_calc')).rejects.toMatchObject({ status: 409 });

    // Mutate Agent config mid-run; captured snapshot MUST remain unchanged!
    await store.updateAgent('sdk-outbound-analysis-agent', {
      systemPrompt: '已被修改的新 Prompt',
      skillIds: [],
      allowedToolNames: [],
    });
    expect(snapshot.agent.systemPrompt).not.toBe('已被修改的新 Prompt');
    expect(snapshot.loadedSkills.length).toBe(1);
    expect(snapshot.authorizedTools.length).toBeGreaterThan(0);
  });
});
