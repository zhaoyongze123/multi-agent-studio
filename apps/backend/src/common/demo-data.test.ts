import { afterEach, describe, expect, it } from 'vitest';
import type { StudioDb } from '../db/client.js';
import { ApplicationsService } from '../modules/applications.service.js';
import { assertDemoDataAllowed, isDemoDataAllowed } from './demo-data.js';

const originalNodeEnv = process.env.NODE_ENV;
const originalProvider = process.env.AGENT_PROVIDER;

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalProvider === undefined) delete process.env.AGENT_PROVIDER;
  else process.env.AGENT_PROVIDER = originalProvider;
});

describe('demo data governance guard', () => {
  it('allows explicit demo seed only in non-production sandbox environment', () => {
    expect(isDemoDataAllowed({ NODE_ENV: 'development', AGENT_PROVIDER: 'sandbox' })).toBe(true);
    expect(() =>
      assertDemoDataAllowed({ NODE_ENV: 'development', AGENT_PROVIDER: 'sandbox' }),
    ).not.toThrow();
  });

  it('rejects production even when provider is sandbox', () => {
    expect(isDemoDataAllowed({ NODE_ENV: 'production', AGENT_PROVIDER: 'sandbox' })).toBe(false);
    expect(() =>
      assertDemoDataAllowed({ NODE_ENV: 'production', AGENT_PROVIDER: 'sandbox' }),
    ).toThrow('生产环境禁止导入演示数据');
  });

  it('rejects workbench provider mode to keep demo presets out of formal business runtime', () => {
    expect(isDemoDataAllowed({ NODE_ENV: 'development', AGENT_PROVIDER: 'workbench' })).toBe(false);
    expect(() =>
      assertDemoDataAllowed({ NODE_ENV: 'development', AGENT_PROVIDER: 'workbench' }),
    ).toThrow('仅 Sandbox 隔离环境允许显式导入演示数据');
  });

  it('refuses application preset seeding in production before touching the database', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AGENT_PROVIDER = 'sandbox';
    const service = new ApplicationsService({} as StudioDb);
    await expect(service.seedDemoPresets()).rejects.toThrow('生产环境禁止导入演示数据');
  });
});
