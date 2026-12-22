import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NativeSandboxManager,
  SandboxCapacityExceededError,
} from './sandbox-manager.js';
import {
  assertSafeWorkspaceRelativePath,
  scrubSensitiveEnv,
} from './sandbox-policy.js';

describe('NativeSandboxManager & Security Policy', () => {
  it('rejects path traversal and absolute paths', () => {
    expect(() => assertSafeWorkspaceRelativePath('../etc/passwd')).toThrow();
    expect(() => assertSafeWorkspaceRelativePath('/etc/passwd')).toThrow();
    expect(() => assertSafeWorkspaceRelativePath('inputs/../../secret')).toThrow();
    expect(assertSafeWorkspaceRelativePath('inputs/sales.csv')).toBe('inputs/sales.csv');
  });

  it('scrubs sensitive environment variables', () => {
    const cleaned = scrubSensitiveEnv({
      DEEPSEEK_API_KEY: 'sk-secret',
      DATABASE_URL: 'postgres://user:pass@localhost/db',
      AUTH_TOKEN: 'tok',
      SAFE_LOCALE: 'zh-CN',
    });
    expect(cleaned).toEqual({ SAFE_LOCALE: 'zh-CN' });
  });

  it('enforces maxConcurrentSessions, exports verified file, and cleans up on closeRunSessions', async () => {
    const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'sbx-mgr-test-'));
    const manager = new NativeSandboxManager({
      mode: 'unix-local',
      workspaceBaseDir: tmpBase,
      maxConcurrentSessions: 1,
      maxOutputBytes: 1024,
    });

    try {
      const handle = await manager.createSession({
        runId: 'run_sbx_1',
        inputs: { 'inputs/data.txt': 'hello-sandbox' },
      });
      expect(manager.getActiveSessionCount()).toBe(1);

      await expect(
        manager.createSession({ runId: 'run_sbx_2' }),
      ).rejects.toBeInstanceOf(SandboxCapacityExceededError);

      const exported = await manager.exportFile(handle.session, 'inputs/data.txt');
      expect(Buffer.from(exported.bytes).toString('utf8')).toBe('hello-sandbox');
      expect(exported.sizeBytes).toBe(13);

      await manager.closeRunSessions('run_sbx_1');
      expect(manager.getActiveSessionCount()).toBe(0);
    } finally {
      await manager.onModuleDestroy();
      await fs.rm(tmpBase, { recursive: true, force: true });
    }
  });
});
