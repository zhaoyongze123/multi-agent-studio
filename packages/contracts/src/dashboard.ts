import { z } from 'zod';

const count = z.number().int().nonnegative();
const timestamp = z.string().datetime();
const version = z.number().int().positive().nullable();

export const DashboardSnapshotSchema = z.object({
  asOf: timestamp,
  counts: z.object({
    pendingTasks: count,
    activeRuns: count,
    failedStartedLast24h: count,
    publishedWorkflows: count,
  }),
  /** 最近 30 天真实运行指标（排除 studio_test 草稿测试记录） */
  metrics: z.object({
    rangeDays: z.literal(30),
    totalExecutions: count,
    successRate: z.number().min(0).max(100).nullable(),
    availableAgents: count,
    avgDurationSeconds: z.number().nonnegative().nullable(),
  }),
  trend: z
    .array(
      z.object({
        date: z.string().min(1),
        total: count,
        completed: count,
        failed: count,
      }),
    )
    .max(31),
  statusBreakdown: z
    .array(z.object({ status: z.string().min(1), count }))
    .max(10),
  workflowBreakdown: z
    .array(z.object({ name: z.string(), count }))
    .max(5),
  pendingTasks: z.array(z.object({
    taskId: z.string().min(1),
    runId: z.string().min(1),
    workflowName: z.string(),
    nodeLabel: z.string(),
    createdAt: timestamp,
  })).max(5),
  recentRuns: z.array(z.object({
    runId: z.string().min(1),
    workflowName: z.string(),
    versionNumber: version,
    status: z.string().min(1),
    startedAt: timestamp,
    finishedAt: timestamp.nullable(),
  })).max(6),
  publishedWorkflows: z.array(z.object({
    workflowId: z.string().min(1),
    name: z.string(),
    description: z.string(),
    versionNumber: z.number().int().positive(),
  })).max(6),
});

export type DashboardSnapshot = z.infer<typeof DashboardSnapshotSchema>;
