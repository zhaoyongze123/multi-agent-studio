import crypto from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { AgentInputItem, Session } from '@openai/agents-core';
import { asc, desc, eq } from 'drizzle-orm';
import type { StudioDb } from '../../../db/client.js';
import { sandboxSessionStates, sdkSessionItems } from '../../../db/schema.js';
import { STUDIO_DB } from '../../../modules/studio.tokens.js';

export interface PersistedSandboxStateRecord {
  sessionCode: string;
  agentId: string;
  backendId: string;
  serializedStateJson: Record<string, unknown>;
  snapshotId?: string | null;
  runStateJson?: Record<string, unknown> | null;
  status: string;
  updatedAt: string;
}

export interface RecoveryPolicyDecision {
  strategy: 'resume_safe' | 'idempotent_reconcile_required';
  reason: string;
}

export function classifyRecoveryPolicy(hasExternalSideEffects: boolean): RecoveryPolicyDecision {
  if (!hasExternalSideEffects) {
    return {
      strategy: 'resume_safe',
      reason: 'Read-only or sandbox-local computation can safely resume from persisted session & snapshot.',
    };
  }
  return {
    strategy: 'idempotent_reconcile_required',
    reason: 'External write side effects require idempotency key reconciliation before replay.',
  };
}

export class PostgresSdkSession implements Session {
  private readonly memoryFallback: AgentInputItem[] = [];

  constructor(
    private readonly sessionCode: string,
    private readonly db?: StudioDb,
  ) {}

  async getSessionId(): Promise<string> {
    return this.sessionCode;
  }

  async getItems(limit?: number): Promise<AgentInputItem[]> {
    if (!this.db) {
      if (limit === undefined || limit <= 0) return [...this.memoryFallback];
      return this.memoryFallback.slice(-limit);
    }

    const rows = await this.db
      .select()
      .from(sdkSessionItems)
      .where(eq(sdkSessionItems.sessionCode, this.sessionCode))
      .orderBy(asc(sdkSessionItems.seq));

    const items = rows.map((row) => row.itemJson as unknown as AgentInputItem);
    if (limit === undefined || limit <= 0) return items;
    return items.slice(-limit);
  }

  async addItems(items: AgentInputItem[]): Promise<void> {
    if (items.length === 0) return;

    if (!this.db) {
      this.memoryFallback.push(...items);
      return;
    }

    const latest = await this.db
      .select({ seq: sdkSessionItems.seq })
      .from(sdkSessionItems)
      .where(eq(sdkSessionItems.sessionCode, this.sessionCode))
      .orderBy(desc(sdkSessionItems.seq))
      .limit(1);

    let nextSeq = (latest[0]?.seq ?? 0) + 1;
    const rows = items.map((item) => ({
      id: `ssi_${crypto.randomUUID().replaceAll('-', '').slice(0, 14)}`,
      sessionCode: this.sessionCode,
      seq: nextSeq++,
      itemJson: item as unknown as Record<string, unknown>,
    }));
    await this.db.insert(sdkSessionItems).values(rows);
  }

  async popItem(): Promise<AgentInputItem | undefined> {
    if (!this.db) {
      return this.memoryFallback.pop();
    }

    const latest = await this.db
      .select()
      .from(sdkSessionItems)
      .where(eq(sdkSessionItems.sessionCode, this.sessionCode))
      .orderBy(desc(sdkSessionItems.seq))
      .limit(1);

    const row = latest[0];
    if (!row) return undefined;

    await this.db.delete(sdkSessionItems).where(eq(sdkSessionItems.id, row.id));
    return row.itemJson as unknown as AgentInputItem;
  }

  async clearSession(): Promise<void> {
    if (!this.db) {
      this.memoryFallback.length = 0;
      return;
    }
    await this.db
      .delete(sdkSessionItems)
      .where(eq(sdkSessionItems.sessionCode, this.sessionCode));
  }
}

@Injectable()
export class NativeSessionStateStore {
  private readonly memoryStates = new Map<string, PersistedSandboxStateRecord>();

  constructor(@Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb) {}

  createSessionHandle(sessionCode: string): PostgresSdkSession {
    return new PostgresSdkSession(sessionCode, this.db);
  }

  async saveState(input: {
    sessionCode: string;
    agentId: string;
    backendId: string;
    serializedStateJson: Record<string, unknown>;
    snapshotId?: string | null;
    runStateJson?: Record<string, unknown> | null;
    status?: string;
  }): Promise<PersistedSandboxStateRecord> {
    const now = new Date();
    const status = input.status ?? 'active';

    if (!this.db) {
      const record: PersistedSandboxStateRecord = {
        sessionCode: input.sessionCode,
        agentId: input.agentId,
        backendId: input.backendId,
        serializedStateJson: input.serializedStateJson,
        snapshotId: input.snapshotId ?? null,
        runStateJson: input.runStateJson ?? null,
        status,
        updatedAt: now.toISOString(),
      };
      this.memoryStates.set(input.sessionCode, record);
      return record;
    }

    await this.db
      .insert(sandboxSessionStates)
      .values({
        sessionCode: input.sessionCode,
        agentId: input.agentId,
        backendId: input.backendId,
        serializedStateJson: input.serializedStateJson,
        snapshotId: input.snapshotId ?? null,
        runStateJson: input.runStateJson ?? null,
        status,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: sandboxSessionStates.sessionCode,
        set: {
          agentId: input.agentId,
          backendId: input.backendId,
          serializedStateJson: input.serializedStateJson,
          snapshotId: input.snapshotId ?? null,
          runStateJson: input.runStateJson ?? null,
          status,
          updatedAt: now,
        },
      });

    return {
      sessionCode: input.sessionCode,
      agentId: input.agentId,
      backendId: input.backendId,
      serializedStateJson: input.serializedStateJson,
      snapshotId: input.snapshotId ?? null,
      runStateJson: input.runStateJson ?? null,
      status,
      updatedAt: now.toISOString(),
    };
  }

  async loadState(sessionCode: string): Promise<PersistedSandboxStateRecord | null> {
    if (!this.db) {
      return this.memoryStates.get(sessionCode) ?? null;
    }

    const rows = await this.db
      .select()
      .from(sandboxSessionStates)
      .where(eq(sandboxSessionStates.sessionCode, sessionCode))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      sessionCode: row.sessionCode,
      agentId: row.agentId,
      backendId: row.backendId,
      serializedStateJson: row.serializedStateJson,
      snapshotId: row.snapshotId,
      runStateJson: row.runStateJson,
      status: row.status,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async deleteState(sessionCode: string): Promise<void> {
    if (!this.db) {
      this.memoryStates.delete(sessionCode);
      return;
    }
    await this.db
      .delete(sandboxSessionStates)
      .where(eq(sandboxSessionStates.sessionCode, sessionCode));
  }
}
