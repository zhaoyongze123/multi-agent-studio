import { afterEach, describe, expect, it } from 'vitest';
import { ModelsService } from './models.service.js';

describe('ModelsService', () => {
  const prevMode = process.env.AGENT_PROVIDER;

  afterEach(() => {
    if (prevMode === undefined) delete process.env.AGENT_PROVIDER;
    else process.env.AGENT_PROVIDER = prevMode;
  });

  it('lists sandbox models without exposing any api keys or secrets', async () => {
    process.env.AGENT_PROVIDER = 'sandbox';
    const service = new ModelsService();
    const res = await service.listModels();
    expect(res.mode).toBe('sandbox');
    expect(res.models.length).toBeGreaterThanOrEqual(4);
    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('apiKey');
    expect(serialized).not.toContain('sk-');
    const ds = res.models.find((m) => m.id === 'deepseek-chat');
    expect(ds?.capabilities.vision).toBe(false);
    expect(ds?.capabilities.tools).toBe(true);
    const gpt = res.models.find((m) => m.id === 'gpt-4o');
    expect(gpt?.capabilities.vision).toBe(true);
  });

  it('lists workbench model cleanly when in workbench mode', async () => {
    process.env.AGENT_PROVIDER = 'workbench';
    const service = new ModelsService();
    const res = await service.listModels();
    expect(res.mode).toBe('workbench');
    expect(res.models.length).toBe(1);
    expect(JSON.stringify(res)).not.toContain('apiKey');
  });
});
