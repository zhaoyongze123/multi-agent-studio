import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertSandboxProviderEnabled,
  getProviderCapabilities,
  resolveAgentProviderMode,
} from './provider-config.js';

describe('provider-config isolation', () => {
  it('defaults to workbench in production and never falls back to sandbox', () => {
    expect(
      resolveAgentProviderMode({
        NODE_ENV: 'production',
        A2A_TEST_SERVICE_URL: 'http://127.0.0.1:4100',
      }),
    ).toBe('workbench');
    expect(() =>
      assertSandboxProviderEnabled({
        NODE_ENV: 'production',
        A2A_TEST_SERVICE_URL: 'http://127.0.0.1:4100',
      }),
    ).toThrow(ForbiddenException);
  });

  it('honors explicit AGENT_PROVIDER=workbench even when sandbox URL is present', () => {
    const env = {
      NODE_ENV: 'development',
      AGENT_PROVIDER: 'workbench',
      SANDBOX_SERVICE_URL: 'http://127.0.0.1:4100',
    };
    expect(resolveAgentProviderMode(env)).toBe('workbench');
    const caps = getProviderCapabilities(env);
    expect(caps.provider).toBe('workbench');
    expect(caps.sandboxEnabled).toBe(false);
    expect(caps.canManageAgents).toBe(false);
    expect(() => assertSandboxProviderEnabled(env)).toThrow(ForbiddenException);
  });

  it('enables sandbox capabilities only when AGENT_PROVIDER=sandbox', () => {
    const env = { AGENT_PROVIDER: 'sandbox' };
    expect(resolveAgentProviderMode(env)).toBe('sandbox');
    const caps = getProviderCapabilities(env);
    expect(caps.sandboxEnabled).toBe(true);
    expect(caps.canUsePlayground).toBe(true);
    expect(() => assertSandboxProviderEnabled(env)).not.toThrow();
  });
});
