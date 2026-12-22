import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Injectable } from '@nestjs/common';
import { asc, eq, gt, and, sql } from 'drizzle-orm';
import {
  createInitialSnapshot,
  reduceExecutionEvent,
  reduceExecutionEvents,
  upcastExecutionEvent,
  upcastRunSnapshot,
  type ExecutionEvent,
  type ExecutionEventType,
  type RunSnapshot,
} from '@studio/contracts';
import type { StudioDb } from '../db/client.js';
import { artifacts, executionEvents, executionSnapshots, workflowRuns } from '../db/schema.js';

/** High-frequency delta events defer snapshot writes until a checkpoint boundary or interval. */
export const DELTA_CHECKPOINT_INTERVAL = 25;

export function shouldPersistSnapshotCheckpoint(
  eventType: ExecutionEventType,
  nextSeq: number,
  lastSnapshotSeq: number,
  hasArtifactWrite: boolean,
): boolean {
  if (hasArtifactWrite) return true;
  if (eventType !== 'node.output.delta') return true;
  return nextSeq - lastSnapshotSeq >= DELTA_CHECKPOINT_INTERVAL;
}

@Injectable()
export class EventStoreService {
  private readonly emitter = new EventEmitter();
  private readonly runLocks = new Map<string, Promise<void>>();

  constructor(private readonly db: StudioDb) {
    this.emitter.setMaxListeners(200);
  }

  private async withRunLock<T>(runId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.runLocks.get(runId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((res) => {
      release = res;
    });
    this.runLocks.set(runId, next);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.runLocks.get(runId) === next) {
        this.runLocks.delete(runId);
      }
    }
  }

  async initSnapshot(
    runId: string,
    workflowId: string,
    workflowVersionId: string,
  ): Promise<RunSnapshot> {
    const snap = createInitialSnapshot(runId, workflowId, workflowVersionId);
    await this.db
      .insert(executionSnapshots)
      .values({
        runId,
        snapshotSeq: 0,
        snapshotJson: snap,
      })
      .onConflictDoNothing();
    return snap;
  }

  async appendEvent(input: {
    runId: string;
    eventId?: string;
    artifactWrite?: typeof artifacts.$inferInsert;
    type: ExecutionEventType;
    nodeId?: string;
    attempt?: number;
    branchKey?: string;
    payload?: Record<string, unknown>;
  }): Promise<ExecutionEvent> {
    return this.withRunLock(input.runId, async () => {
      const event = await this.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.runId}))`);

        const [runRow] = await tx
          .select()
          .from(workflowRuns)
          .where(eq(workflowRuns.id, input.runId))
          .limit(1);

        if (input.eventId) {
          const [prior] = await tx
            .select()
            .from(executionEvents)
            .where(eq(executionEvents.eventId, input.eventId))
            .limit(1);
          if (prior) {
            if (prior.runId !== input.runId || prior.type !== input.type) {
              throw new Error('Conflicting execution event identity');
            }
            return upcastExecutionEvent(prior);
          }
        }

        const nextSeq = (runRow?.latestSeq ?? 0) + 1;
        const created = upcastExecutionEvent({
          eventId: input.eventId ?? crypto.randomUUID(),
          runId: input.runId,
          seq: nextSeq,
          timestamp: new Date().toISOString(),
          nodeId: input.nodeId,
          attempt: input.attempt,
          branchKey: input.branchKey,
          type: input.type,
          payload: input.payload ?? {},
        });

        await tx.insert(executionEvents).values({
          eventId: created.eventId,
          runId: created.runId,
          seq: created.seq,
          timestamp: created.timestamp,
          nodeId: created.nodeId ?? null,
          attempt: created.attempt ?? null,
          branchKey: created.branchKey ?? null,
          type: created.type,
          payload: created.payload,
        });

        await tx
          .update(workflowRuns)
          .set({ latestSeq: nextSeq })
          .where(eq(workflowRuns.id, input.runId));

        const [snapRow] = await tx
          .select()
          .from(executionSnapshots)
          .where(eq(executionSnapshots.runId, input.runId))
          .limit(1);

        const lastSnapshotSeq = snapRow?.snapshotSeq ?? 0;
        const persistCheckpoint = shouldPersistSnapshotCheckpoint(
          created.type,
          nextSeq,
          lastSnapshotSeq,
          Boolean(input.artifactWrite),
        );

        if (persistCheckpoint) {
          let baseSnap = snapRow
            ? upcastRunSnapshot(snapRow.snapshotJson as RunSnapshot)
            : createInitialSnapshot(
                input.runId,
                runRow?.workflowId ?? 'unknown',
                runRow?.workflowVersionId ?? 'unknown',
              );

          // Catch up any un-checkpointed tail events (e.g., skipped streaming deltas)
          // before reducing the current event so checkpoint state stays exact.
          if (baseSnap.appliedSeq < created.seq - 1) {
            const tailRows = await tx
              .select()
              .from(executionEvents)
              .where(
                and(
                  eq(executionEvents.runId, input.runId),
                  gt(executionEvents.seq, baseSnap.appliedSeq),
                ),
              )
              .orderBy(asc(executionEvents.seq));
            const tailEvents = tailRows
              .filter((r) => r.seq < created.seq)
              .map((r) => upcastExecutionEvent(r));
            if (tailEvents.length > 0) {
              baseSnap = reduceExecutionEvents(baseSnap, tailEvents);
            }
          }

          const updatedSnap = reduceExecutionEvent(baseSnap, created);
          if (input.artifactWrite) {
            if (
              !updatedSnap.artifacts.some(
                (artifact) => artifact.artifactId === input.artifactWrite?.id,
              )
            ) {
              throw new Error('Artifact event was not accepted by the execution projection');
            }
            // Native 二进制产物在 NativeArtifactService 已落库同一 artifacts 行，事件写入保持幂等
            await tx.insert(artifacts).values(input.artifactWrite).onConflictDoNothing();
          }

          await tx
            .insert(executionSnapshots)
            .values({
              runId: input.runId,
              snapshotSeq: updatedSnap.appliedSeq,
              snapshotJson: updatedSnap,
            })
            .onConflictDoUpdate({
              target: executionSnapshots.runId,
              set: {
                snapshotSeq: updatedSnap.appliedSeq,
                snapshotJson: updatedSnap,
                updatedAt: new Date(),
              },
            });
        }

        return created;
      });

      this.emitter.emit(`run:${input.runId}`, event);
      return event;
    });
  }

  async getSnapshot(runId: string): Promise<RunSnapshot | null> {
    const [row] = await this.db
      .select()
      .from(executionSnapshots)
      .where(eq(executionSnapshots.runId, runId))
      .limit(1);
    if (!row) return null;

    const baseSnap = upcastRunSnapshot(row.snapshotJson as RunSnapshot);
    const tailEvents = await this.getEventsAfter(runId, baseSnap.appliedSeq);
    if (tailEvents.length === 0) return baseSnap;
    return reduceExecutionEvents(baseSnap, tailEvents);
  }

  async getEventsAfter(runId: string, afterSeq: number): Promise<ExecutionEvent[]> {
    const rows = await this.db
      .select()
      .from(executionEvents)
      .where(and(eq(executionEvents.runId, runId), gt(executionEvents.seq, afterSeq)))
      .orderBy(asc(executionEvents.seq));

    return rows.map((r) => upcastExecutionEvent(r));
  }

  subscribe(runId: string, listener: (event: ExecutionEvent) => void): () => void {
    const channel = `run:${runId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }
}
