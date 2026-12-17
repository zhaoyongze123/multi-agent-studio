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
