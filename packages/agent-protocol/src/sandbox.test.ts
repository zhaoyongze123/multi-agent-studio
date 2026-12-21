import { describe, expect, it } from 'vitest';
import {
  buildProviderCapabilities,
  composeAgentInstructionsWithSkills,
  isAllowedApiKeyEnvRef,
  parseAndMigrateSandboxConfig,
  SANDBOX_DEFAULT_MODEL_NAME,
} from './sandbox.js';

describe('sandbox protocol contracts', () => {
  it('enforces strict env var allowlist for ModelConfig apiKeyEnvRef', () => {
    expect(isAllowedApiKeyEnvRef('DEEPSEEK_API_KEY')).toBe(true);
    expect(isAllowedApiKeyEnvRef('OPENAI_API_KEY')).toBe(true);
    expect(isAllowedApiKeyEnvRef('DATABASE_URL')).toBe(false);
    expect(isAllowedApiKeyEnvRef('sk-1234567890')).toBe(false);
    expect(isAllowedApiKeyEnvRef('CUSTOM_KEY', ['CUSTOM_KEY'])).toBe(true);
  });

  it('builds server-authoritative provider capabilities for workbench vs sandbox', () => {
    const wb = buildProviderCapabilities('workbench');
    expect(wb.sandboxEnabled).toBe(false);
    expect(wb.canManageAgents).toBe(false);
    expect(wb.canUsePlayground).toBe(false);
    expect(wb.workbenchReady).toBe(false);

    const sb = buildProviderCapabilities('sandbox');
    expect(sb.sandboxEnabled).toBe(true);
    expect(sb.canManageAgents).toBe(true);
    expect(sb.canManageModels).toBe(true);
    expect(sb.canManageSkills).toBe(true);
    expect(sb.canManageConnectors).toBe(true);
    expect(sb.canUsePlayground).toBe(true);
  });

  it('composes loaded Markdown skills into agent instructions and defaults model to deepseek-flash', () => {
    expect(SANDBOX_DEFAULT_MODEL_NAME).toBe('deepseek-flash');
    const instructions = composeAgentInstructionsWithSkills('你是风控核验专家。', [
      {
        id: 'skill_risk',
        name: '企业风控核验规范',
        version: 'v1',
        description: '差异率与合规检查规范',
        content: '- 差异率 <= 2% 放行\n- 异常 SKU 必须给出原因',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    expect(instructions).toContain('你是风控核验专家。');
    expect(instructions).toContain('### Skill: 企业风控核验规范 (v1)');
    expect(instructions).toContain('差异率 <= 2% 放行');
  });

  it('validates and migrates sandbox config schema versions safely', () => {
    const migrated = parseAndMigrateSandboxConfig({
      models: [],
      skills: [],
      agents: [],
    });
    expect(migrated.schemaVersion).toBe(1);
    expect(() =>
      parseAndMigrateSandboxConfig({ schemaVersion: 99, models: [], skills: [], agents: [] }),
    ).toThrow(/Unsupported sandbox config schemaVersion=99/);
  });
});
