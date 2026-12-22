import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { Injectable, Optional, type OnModuleDestroy } from '@nestjs/common';
import {
  Manifest,
  dir,
  file,
  type Entry,
  type SandboxSession,
} from '@openai/agents-core/sandbox';
import {
  DockerSandboxClient,
  UnixLocalSandboxClient,
} from '@openai/agents-core/sandbox/local';
import {
  assertSafeWorkspaceRelativePath,
  buildContainerSecurityLabels,
  resolveSandboxPolicy,
  scrubSensitiveEnv,
  type NativeSandboxMode,
  type NativeSandboxPolicyConfig,
} from './sandbox-policy.js';

export interface CreateSandboxSessionOptions {
  runId: string;
  inputs?: Record<string, string | Uint8Array>;
  extraEntries?: Record<string, Entry>;
  env?: Record<string, string>;
  mode?: NativeSandboxMode;
  snapshotDir?: string;
}

export interface ManagedSandboxHandle {
  sessionId: string;
  runId: string;
  mode: NativeSandboxMode;
  session: SandboxSession;
  client: DockerSandboxClient | UnixLocalSandboxClient;
}

export interface ExportedSandboxFile {
  path: string;
  bytes: Uint8Array;
  sizeBytes: number;
  sha256: string;
}

export class SandboxCapacityExceededError extends Error {
  constructor(maxConcurrent: number) {
    super(`Sandbox concurrent session limit reached (${maxConcurrent})`);
    this.name = 'SandboxCapacityExceededError';
  }
}

@Injectable()
export class NativeSandboxManager implements OnModuleDestroy {
  private readonly policy: NativeSandboxPolicyConfig;
  private readonly activeHandles = new Map<string, ManagedSandboxHandle>();

  constructor(@Optional() policyOverride?: Partial<NativeSandboxPolicyConfig>) {
    this.policy = {
      ...resolveSandboxPolicy(),
      ...policyOverride,
    };
  }

  getActiveSessionCount(): number {
    return this.activeHandles.size;
  }

  getPolicy(): NativeSandboxPolicyConfig {
    return this.policy;
  }

  async createSession(options: CreateSandboxSessionOptions): Promise<ManagedSandboxHandle> {
    if (this.activeHandles.size >= this.policy.maxConcurrentSessions) {
      throw new SandboxCapacityExceededError(this.policy.maxConcurrentSessions);
    }

    const mode = options.mode ?? this.policy.mode;
    await fs.mkdir(this.policy.workspaceBaseDir, { recursive: true });
    if (options.snapshotDir) {
      await fs.mkdir(options.snapshotDir, { recursive: true });
    }

    const entries: Record<string, Entry> = {
      outputs: dir(),
      ...(options.extraEntries ?? {}),
    };

    if (options.inputs) {
      for (const [relPath, content] of Object.entries(options.inputs)) {
        const safePath = assertSafeWorkspaceRelativePath(relPath);
        entries[safePath] = file({ content });
      }
    }

    const safeEnv = options.env ? scrubSensitiveEnv(options.env) : undefined;
    const manifest = new Manifest({
      entries,
      ...(safeEnv ? { environment: safeEnv } : {}),
    });

    const snapshotSpec = options.snapshotDir
      ? { type: 'local' as const, baseDir: options.snapshotDir }
      : undefined;

    const client =
      mode === 'docker'
        ? new DockerSandboxClient({
            workspaceBaseDir: this.policy.workspaceBaseDir,
            image: this.policy.dockerImage,
            networkMode: this.policy.networkMode,
            labels: buildContainerSecurityLabels(this.policy, options.runId),
            ...(snapshotSpec ? { snapshot: snapshotSpec } : {}),
          })
        : new UnixLocalSandboxClient({
            workspaceBaseDir: this.policy.workspaceBaseDir,
            ...(snapshotSpec ? { snapshot: snapshotSpec } : {}),
          });

    const session = await client.create({ manifest });
    const sessionId = `sbx_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const handle: ManagedSandboxHandle = {
      sessionId,
      runId: options.runId,
      mode,
      session,
      client,
    };
    this.activeHandles.set(sessionId, handle);
    return handle;
  }

  async exportFile(session: SandboxSession, relPath: string): Promise<ExportedSandboxFile> {
    const safePath = assertSafeWorkspaceRelativePath(relPath);
    if (!session.readFile) {
      throw new Error('SandboxSession does not implement readFile()');
    }
    const raw = await session.readFile({
      path: safePath,
      maxBytes: this.policy.maxOutputBytes + 1,
    });
    const bytes = typeof raw === 'string' ? new TextEncoder().encode(raw) : raw;
    if (bytes.byteLength > this.policy.maxOutputBytes) {
      throw new Error(
        `Sandbox file "${safePath}" exceeds maxOutputBytes (${this.policy.maxOutputBytes})`,
      );
    }
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    return {
      path: safePath,
      bytes,
      sizeBytes: bytes.byteLength,
      sha256: digest,
    };
  }

  async closeSession(sessionId: string): Promise<void> {
    const handle = this.activeHandles.get(sessionId);
    if (!handle) return;
    this.activeHandles.delete(sessionId);
    await handle.session.close?.();
  }

  async closeRunSessions(runId: string): Promise<void> {
    const matching = Array.from(this.activeHandles.values()).filter((h) => h.runId === runId);
    await Promise.allSettled(matching.map((h) => this.closeSession(h.sessionId)));
  }

  async onModuleDestroy(): Promise<void> {
    const all = Array.from(this.activeHandles.keys());
    await Promise.allSettled(all.map((id) => this.closeSession(id)));
  }
}
