import crypto from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import type { SessionPolicy } from '@studio/workflow-dsl';
import type { StudioDb } from '../db/client.js';
import { sessionBindings } from '../db/schema.js';

@Injectable()
export class SessionManagerService {
  private readonly sessionLocks = new Map<string, Promise<void>>();

  constructor(
    private readonly db: StudioDb,
    private readonly pool: pg.Pool,
  ) {}

  async resolveSessionCode(params: {
    runId: string;
    nodeId: string;
    attempt: number;
    agentId: string;
    policy: SessionPolicy;
    workspaceSessionCode?: string;
  }): Promise<string> {
    let scopeKey: string;
    switch (params.policy.mode) {
      case 'new_per_attempt':
        scopeKey = `run:${params.runId}:node:${params.nodeId}:att:${params.attempt}`;
        break;
      case 'reuse_within_run':
        scopeKey = `run:${params.runId}:node:${params.nodeId}`;
        break;
      case 'reuse_by_key':
        scopeKey = `key:${params.runId}:node:${params.nodeId}:agent:${params.agentId}`;
        break;
      case 'inherit_workspace':
        scopeKey = params.workspaceSessionCode
          ? `ws:${params.workspaceSessionCode}`
          : `run:${params.runId}:ws`;
        break;
    }

    const [existing] = await this.db
      .select()
      .from(sessionBindings)
      .where(
        and(eq(sessionBindings.scopeKey, scopeKey), eq(sessionBindings.agentId, params.agentId)),
      )
      .limit(1);

    if (existing) {
      return existing.sessionCode;
    }

    const sessionCode = `cs_mas_${crypto.randomUUID().replace(/-/g, '')}`;
    await this.db
      .insert(sessionBindings)
      .values({
        id: crypto.randomUUID(),
        scopeKey,
        agentId: params.agentId,
        sessionCode,
      })
      .onConflictDoNothing();

    const [row] = await this.db
      .select()
      .from(sessionBindings)
      .where(
        and(eq(sessionBindings.scopeKey, scopeKey), eq(sessionBindings.agentId, params.agentId)),
      )
      .limit(1);

    return row?.sessionCode ?? sessionCode;
  }

  async withSessionLock<T>(
    sessionCode: string,
    runId: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    const prev = this.sessionLocks.get(sessionCode) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((res) => {
      release = res;
    });
    this.sessionLocks.set(sessionCode, next);
    await prev;

    const lockClient = await this.pool.connect();
    try {
      // Cross-instance mutual exclusion via PostgreSQL advisory lock
      await lockClient.query('SELECT pg_advisory_lock(hashtext($1))', [sessionCode]);

      await this.db
        .update(sessionBindings)
        .set({
          lockedByRunId: runId,
          lockExpiresAt: new Date(Date.now() + 120_000),
        })
        .where(eq(sessionBindings.sessionCode, sessionCode));

      try {
        return await fn();
      } finally {
        await this.db
          .update(sessionBindings)
          .set({ lockedByRunId: null, lockExpiresAt: null })
          .where(eq(sessionBindings.sessionCode, sessionCode));
        await lockClient
          .query('SELECT pg_advisory_unlock(hashtext($1))', [sessionCode])
          .catch(() => undefined);
      }
    } finally {
      lockClient.release();
      release();
      if (this.sessionLocks.get(sessionCode) === next) {
        this.sessionLocks.delete(sessionCode);
      }
    }
  }
}
