import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, ne, sql } from 'drizzle-orm';
import { DashboardSnapshotSchema, type DashboardSnapshot } from '@studio/contracts';
import type { StudioDb } from '../db/client.js';
import {
  agentRegistry,
  humanTasks,
  workflowRuns,
  workflows,
  workflowVersions,
} from '../db/schema.js';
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
      const windowStart = new Date(asOf.getTime() - 30 * 24 * 60 * 60 * 1000);
      const productionRunsOnly = ne(workflowRuns.triggerSource, 'studio_test');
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
      const [runCounts] = await tx
        .select({
          activeRuns: sql<number>`count(*) filter (where ${workflowRuns.status} in ('pending', 'running', 'waiting_human'))::int`,
          failedStartedLast24h: sql<number>`count(*) filter (where ${workflowRuns.status} = 'failed' and ${workflowRuns.startedAt} >= ${since})::int`,
        })
        .from(workflowRuns)
        .where(ne(workflowRuns.triggerSource, 'studio_test'));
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

      // 最近 30 天聚合指标（仅真实业务执行，草稿测试不污染正式统计）
      const [windowStats] = await tx
        .select({
          totalExecutions: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where ${workflowRuns.status} = 'completed')::int`,
          terminal: sql<number>`count(*) filter (where ${workflowRuns.status} in ('completed', 'failed', 'cancelled'))::int`,
          avgDurationSeconds: sql<
            string | null
          >`avg(extract(epoch from (${workflowRuns.finishedAt} - ${workflowRuns.startedAt}))) filter (where ${workflowRuns.status} = 'completed' and ${workflowRuns.finishedAt} is not null)`,
        })
        .from(workflowRuns)
        .where(and(productionRunsOnly, gte(workflowRuns.startedAt, windowStart)));

      const [availableAgents] = await tx
        .select({ value: count() })
        .from(agentRegistry)
        .where(eq(agentRegistry.status, 'published'));

      const trendRows = await tx
        .select({
          day: sql<string>`to_char(date_trunc('day', ${workflowRuns.startedAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
          total: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where ${workflowRuns.status} = 'completed')::int`,
          failed: sql<number>`count(*) filter (where ${workflowRuns.status} = 'failed')::int`,
        })
        .from(workflowRuns)
        .where(and(productionRunsOnly, gte(workflowRuns.startedAt, windowStart)))
        .groupBy(sql`date_trunc('day', ${workflowRuns.startedAt} at time zone 'UTC')`)
        .orderBy(sql`date_trunc('day', ${workflowRuns.startedAt} at time zone 'UTC') asc`);

      const statusRows = await tx
        .select({
          status: workflowRuns.status,
          value: sql<number>`count(*)::int`,
        })
        .from(workflowRuns)
        .where(and(productionRunsOnly, gte(workflowRuns.startedAt, windowStart)))
        .groupBy(workflowRuns.status)
        .orderBy(desc(sql`count(*)`));

      const workflowBreakdownRows = await tx
        .select({
          name: workflowName,
          value: sql<number>`count(*)::int`,
        })
        .from(workflowRuns)
        .leftJoin(workflowVersions, runVersionJoin)
        .where(and(productionRunsOnly, gte(workflowRuns.startedAt, windowStart)))
        .groupBy(workflowName)
        .orderBy(desc(sql`count(*)`))
        .limit(5);

      const trendMap = new Map(trendRows.map((row) => [row.day, row]));
      const trend: DashboardSnapshot['trend'] = [];
      for (let i = 29; i >= 0; i--) {
        const day = new Date(asOf.getTime() - i * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
        const row = trendMap.get(day);
        trend.push({
          date: day,
          total: row?.total ?? 0,
          completed: row?.completed ?? 0,
          failed: row?.failed ?? 0,
        });
      }

      const terminal = windowStats?.terminal ?? 0;
      const completed = windowStats?.completed ?? 0;
      const avgDurationRaw = windowStats?.avgDurationSeconds;
      const avgDurationSeconds =
        avgDurationRaw !== null && avgDurationRaw !== undefined
          ? Math.max(0, Math.round(Number(avgDurationRaw) * 10) / 10)
          : null;

      return DashboardSnapshotSchema.parse({
        asOf: asOf.toISOString(),
        counts: {
          pendingTasks: pending?.value ?? 0,
          activeRuns: runCounts?.activeRuns ?? 0,
          failedStartedLast24h: runCounts?.failedStartedLast24h ?? 0,
          publishedWorkflows: published?.value ?? 0,
        },
        metrics: {
          rangeDays: 30,
          totalExecutions: windowStats?.totalExecutions ?? 0,
          successRate:
            terminal > 0 ? Math.round((completed / terminal) * 1000) / 10 : null,
          availableAgents: availableAgents?.value ?? 0,
          avgDurationSeconds,
        },
        trend,
        statusBreakdown: statusRows.map((row) => ({ status: row.status, count: row.value })),
        workflowBreakdown: workflowBreakdownRows.map((row) => ({
          name: row.name,
          count: row.value,
        })),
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
