import { assistant, user } from '@openai/agents-core';
import { describe, expect, it } from 'vitest';
import {
  classifyRecoveryPolicy,
  NativeSessionStateStore,
  PostgresSdkSession,
} from './session-store.js';

describe('NativeSessionStateStore & PostgresSdkSession', () => {
  it('implements full SDK Session contract (add/get/limit/pop/clear)', async () => {
    const session = new PostgresSdkSession('conv_sess_1');
    expect(await session.getSessionId()).toBe('conv_sess_1');

    await session.addItems([
      user('Turn 1 question'),
      assistant('Turn 1 answer'),
      user('Turn 2 question'),
    ]);

    const all = await session.getItems();
    expect(all).toHaveLength(3);

    const limited = await session.getItems(2);
    expect(limited).toHaveLength(2);

    const popped = await session.popItem();
    expect(popped).toBeDefined();
    expect(await session.getItems()).toHaveLength(2);

    await session.clearSession();
    expect(await session.getItems()).toEqual([]);
  });

  it('persists, reloads, and deletes sandbox session & snapshot states', async () => {
    const store = new NativeSessionStateStore();
    await store.saveState({
      sessionCode: 'sbx_sess_1',
      agentId: 'analyst-agent',
      backendId: 'docker',
      serializedStateJson: { containerId: 'ctr_123', workspaceReady: true },
      snapshotId: 'snap_01',
      runStateJson: { turn: 2 },
      status: 'paused',
    });

    const loaded = await store.loadState('sbx_sess_1');
    expect(loaded).not.toBeNull();
    expect(loaded?.backendId).toBe('docker');
    expect(loaded?.snapshotId).toBe('snap_01');
    expect(loaded?.serializedStateJson).toEqual({ containerId: 'ctr_123', workspaceReady: true });

    await store.deleteState('sbx_sess_1');
    expect(await store.loadState('sbx_sess_1')).toBeNull();
  });

  it('classifies recovery policy by external side effects', () => {
    expect(classifyRecoveryPolicy(false).strategy).toBe('resume_safe');
    expect(classifyRecoveryPolicy(true).strategy).toBe('idempotent_reconcile_required');
  });
});
