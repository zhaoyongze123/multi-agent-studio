import { describe, expect, it } from 'vitest';
import {
  buildProviderCapabilities,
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

  it('defaults sandbox model to deepseek-flash', () => {
    expect(SANDBOX_DEFAULT_MODEL_NAME).toBe('deepseek-flash');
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
