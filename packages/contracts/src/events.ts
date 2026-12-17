import { z } from 'zod';

export const NodeExecutionStatusSchema = z.enum([
  'pending',
  'queued',
  'running',
  'retrying',
  'waiting_human',
  'succeeded',
  'failed',
  'skipped',
  'cancelled',
]);
export type NodeExecutionStatus = z.infer<typeof NodeExecutionStatusSchema>;

export const WorkflowRunStatusSchema = z.enum([
  'pending',
  'running',
  'waiting_human',
  'cancelling',
  'cancel_failed',
  'completed',
  'failed',
  'cancelled',
]);
export type WorkflowRunStatus = z.infer<typeof WorkflowRunStatusSchema>;

export const ExecutionEventTypeSchema = z.enum([
  'workflow.started',
  'workflow.completed',
  'workflow.failed',
  'workflow.cancelling',
  'workflow.cancel_failed',
  'workflow.cancelled',
  'node.queued',
  'node.started',
  'node.retrying',
  'node.output.delta',
  'node.tool.started',
  'node.tool.completed',
  'node.completed',
  'node.failed',
  'node.skipped',
  'edge.traversed',
  'human.waiting',
  'human.resolved',
  'artifact.created',
]);
export type ExecutionEventType = z.infer<typeof ExecutionEventTypeSchema>;

export const ExecutionEventSchema = z.object({
  eventId: z.string().min(1),
  runId: z.string().min(1),
  seq: z.number().int().min(1),
  timestamp: z.string(),
  nodeId: z.string().optional(),
  attempt: z.number().int().min(1).optional(),
  branchKey: z.string().optional(),
  type: ExecutionEventTypeSchema,
  payload: z.record(z.unknown()).default({}),
});
export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;

export interface ArtifactRefDto {
  artifactId: string;
  runId: string;
  nodeId: string;
  attempt: number;
  name: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  previewText?: string;
}

export interface NodeToolCallDto {
  callId: string;
  toolName: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt?: string;
  summary?: string;
}

export interface NodeAttemptDto {
  attempt: number;
  status: NodeExecutionStatus;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  sessionCode?: string;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  streamingText: string;
  toolCalls: NodeToolCallDto[];
  artifacts: ArtifactRefDto[];
  error?: string;
}

export interface NodeRuntimeState {
  nodeId: string;
  status: NodeExecutionStatus;
  currentAttempt: number;
  attempts: NodeAttemptDto[];
  lastUpdatedAt?: string;
}

export interface EdgeRuntimeState {
  edgeId: string;
  traversedCount: number;
  active: boolean;
  lastTraversedAt?: string;
}

export interface RunSnapshot {
  runId: string;
  workflowId: string;
  workflowVersionId: string;
  status: WorkflowRunStatus;
  appliedSeq: number;
  startedAt?: string;
  finishedAt?: string;
  nodes: Record<string, NodeRuntimeState>;
  edges: Record<string, EdgeRuntimeState>;
  artifacts: ArtifactRefDto[];
  output?: Record<string, unknown>;
  error?: string;
}

export interface HumanTaskDto {
  taskId: string;
  runId: string;
  nodeId: string;
  nodeLabel: string;
  attempt: number;
  status: 'pending' | 'resolved' | 'expired';
  prompt: string;
  formSchema: Array<{ key: string; type: string; required?: boolean; description?: string }>;
  context: Record<string, unknown>;
  response?: Record<string, unknown>;
  createdAt: string;
  resolvedAt?: string;
}
