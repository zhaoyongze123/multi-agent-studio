import { describe, expect, it } from 'vitest';
import { getAgentSourceLabel } from './provider-boundary';

describe('agent provider boundary labels', () => {
  it('distinguishes native, workbench and sandbox discovery sources', () => {
    expect(getAgentSourceLabel('native')).toBe('Native');
    expect(getAgentSourceLabel('workbench')).toBe('Workbench');
    expect(getAgentSourceLabel('workbench-pending')).toBe('Workbench（待同步）');
    expect(getAgentSourceLabel('cached')).toBe('Sandbox 缓存');
    expect(getAgentSourceLabel('a2a')).toBe('A2A');
  });

  it('falls back to raw source for unknown providers', () => {
    expect(getAgentSourceLabel('custom-provider')).toBe('custom-provider');
  });
});
