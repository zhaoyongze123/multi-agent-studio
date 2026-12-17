import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { DashboardSnapshotSchema, type DashboardSnapshot } from '@studio/contracts';
import type { StudioDb } from '../db/client.js';
import { humanTasks, workflowRuns, workflows, workflowVersions } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

@Injectable()
export class DashboardService {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  async getSnapshot(): Promise<DashboardSnapshot> {
    // A single read-only MVCC snapshot keeps counters and previews consistent.
    // No Agent discovery, DSL transfer, or workflow execution on the home page.
    return this.db.transaction(async (tx) => {
      const asOf = new Date();
      const since = new Date(asOf.getTime() - 24 * 60 * 60 * 1000);
      const publishedJoin = and(
        eq(workflows.publishedVersionId, workflowVersions.id),
        eq(workflows.id, workflowVersions.workflowId),
      );
      const runVersionJoin = and(
        eq(workflowRuns.workflowVersionId, workflowVersions.id),
        eq(workflowRuns.workflowId, workflowVersions.workflowId),
      );
      const workflowName = sql<string>`coalesce(nullif(${workflowVersions.dslJson}->'meta'->>'name', ''), '未命名流程')`;
      const description = sql<string>`coalesce(${workflowVersions.dslJson}->'meta'->>'description', '')`;

      const [pending] = await tx.select({ value: count() }).from(humanTasks)
        .innerJoin(workflowRuns, eq(humanTasks.runId, workflowRuns.id))
        .where(
          and(
            eq(humanTasks.status, 'pending'),
            ne(workflowRuns.triggerSource, 'studio_test'),
          ),
        );
      const [active] = await tx.select({ value: count() }).from(workflowRuns)
        .where(
          and(
            ne(workflowRuns.triggerSource, 'studio_test'),
            inArray(workflowRuns.status, ['pending', 'running', 'waiting_human']),
          ),
        );
      const [failed] = await tx.select({ value: count() }).from(workflowRuns)
        .where(
          and(
            ne(workflowRuns.triggerSource, 'studio_test'),
            eq(workflowRuns.status, 'failed'),
            gte(workflowRuns.startedAt, since),
          ),
        );
      const [published] = await tx.select({ value: count() }).from(workflows)
        .innerJoin(workflowVersions, publishedJoin)
        .where(eq(workflows.status, 'published'));

      const tasks = await tx.select({
        taskId: humanTasks.id,
        runId: humanTasks.runId,
        workflowName,
        nodeLabel: humanTasks.nodeLabel,
        createdAt: humanTasks.createdAt,
      }).from(humanTasks)
        .innerJoin(workflowRuns, eq(humanTasks.runId, workflowRuns.id))
        .leftJoin(workflowVersions, runVersionJoin)
        .where(
          and(
            eq(humanTasks.status, 'pending'),
            ne(workflowRuns.triggerSource, 'studio_test'),
          ),
        )
        .orderBy(asc(humanTasks.createdAt), asc(humanTasks.id))
        .limit(5);

      const runs = await tx.select({
        runId: workflowRuns.id,
        workflowName,
        versionNumber: workflowVersions.versionNumber,
        status: workflowRuns.status,
        startedAt: workflowRuns.startedAt,
        finishedAt: workflowRuns.finishedAt,
      }).from(workflowRuns)
        .leftJoin(workflowVersions, runVersionJoin)
        .where(ne(workflowRuns.triggerSource, 'studio_test'))
        .orderBy(desc(workflowRuns.startedAt), asc(workflowRuns.id))
        .limit(6);

      const available = await tx.select({
        workflowId: workflows.id,
        name: workflowName,
        description,
        versionNumber: workflowVersions.versionNumber,
      }).from(workflows)
        .innerJoin(workflowVersions, publishedJoin)
        .where(eq(workflows.status, 'published'))
        .orderBy(desc(workflowVersions.createdAt), asc(workflows.id))
        .limit(6);

      return DashboardSnapshotSchema.parse({
        asOf: asOf.toISOString(),
        counts: {
          pendingTasks: pending?.value ?? 0,
          activeRuns: active?.value ?? 0,
          failedStartedLast24h: failed?.value ?? 0,
          publishedWorkflows: published?.value ?? 0,
        },
        pendingTasks: tasks.map((task) => ({ ...task, createdAt: task.createdAt.toISOString() })),
        recentRuns: runs.map((run) => ({
          ...run,
          versionNumber:
            run.versionNumber && run.versionNumber > 0 ? run.versionNumber : null,
          startedAt: run.startedAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
        })),
        publishedWorkflows: available,
      });
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
}
