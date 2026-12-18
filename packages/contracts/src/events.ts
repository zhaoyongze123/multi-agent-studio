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
  'invocation.started',
  'invocation.accepted',
  'invocation.completed',
  'invocation.failed',
  'invocation.cancelled',
  'group.started',
  'group.completed',
  'group.failed',
]);
export type ExecutionEventType = z.infer<typeof ExecutionEventTypeSchema>;

/** Stable logical identity, persisted in the existing event payload and snapshot.
 * attempt is a business occurrence; techAttempt is the technical attempt.
 */
export const InvocationIdentitySchema = z.object({
  invocationId: z.string().min(1),
  nodeExecutionId: z.string().min(1),
  nodeId: z.string().min(1),
  attempt: z.number().int().positive(),
  techAttempt: z.number().int().positive(),
  agentId: z.string().min(1),
  name: z.string().min(1),
  role: z.enum(['agent', 'supervisor', 'member']),
  parentInvocationId: z.string().optional(),
  groupId: z.string().optional(),
  ordinal: z.number().int().nonnegative().optional(),
  supervisorTurn: z.number().int().positive().optional(),
});
export type InvocationIdentity = z.infer<typeof InvocationIdentitySchema>;

export const CollaborationPlanSchema = z
  .object({
    groupId: z.string().min(1),
    mode: z.enum(['serial', 'parallel']),
    parentInvocationId: z.string().optional(),
    members: z.array(InvocationIdentitySchema).min(1),
  })
  .superRefine((plan, ctx) => {
    if (
      new Set(plan.members.map((m) => m.invocationId)).size !== plan.members.length ||
      plan.members.some(
        (m) => m.groupId !== plan.groupId || m.parentInvocationId !== plan.parentInvocationId,
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid collaboration member identity',
      });
    }
  });
export type CollaborationPlan = z.infer<typeof CollaborationPlanSchema>;

const scopedPayloadSchemas = {
  'invocation.started': z.object({ invocation: InvocationIdentitySchema }),
  'invocation.accepted': z.object({
    invocationId: z.string().min(1),
    taskId: z.string().min(1),
    contextId: z.string().min(1),
  }),
  'invocation.completed': z.object({
    invocationId: z.string().min(1),
    output: z.record(z.unknown()),
    durationMs: z.number().nonnegative(),
    taskId: z.string().optional(),
    contextId: z.string().optional(),
  }),
  'invocation.failed': z.object({ invocationId: z.string().min(1), error: z.string() }),
  'invocation.cancelled': z.object({ invocationId: z.string().min(1), error: z.string() }),
  'group.started': CollaborationPlanSchema,
  'group.completed': z.object({ groupId: z.string().min(1) }),
  'group.failed': z.object({ groupId: z.string().min(1), error: z.string() }),
} as const;

export const ExecutionEventSchema = z
  .object({
    eventId: z.string().min(1),
    runId: z.string().min(1),
    seq: z.number().int().min(1),
    timestamp: z.string(),
    nodeId: z.string().optional(),
    attempt: z.number().int().min(1).optional(),
    branchKey: z.string().optional(),
    type: ExecutionEventTypeSchema,
    payload: z.record(z.unknown()).default({}),
  })
  .superRefine((event, ctx) => {
    const schema = scopedPayloadSchemas[event.type as keyof typeof scopedPayloadSchemas];
    if (schema && !schema.safeParse(event.payload).success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['payload'],
        message: 'Invalid execution lifecycle payload',
      });
    }
    if (
      'invocationId' in event.payload &&
      [
        'node.output.delta',
        'node.tool.started',
        'node.tool.completed',
        'artifact.created',
      ].includes(event.type)
    ) {
      const contentSchema = z.object({
        invocationId: z.string().min(1),
        partId: z.string().min(1),
      });
      if (!contentSchema.safeParse(event.payload).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payload'],
          message: 'Scoped content requires invocationId and partId',
        });
      }
    }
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
  invocationId?: string;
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

export type InvocationPart =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'tool'; id: string; tool: NodeToolCallDto }
  | { kind: 'artifact'; id: string; artifact: ArtifactRefDto };

export interface InvocationState extends InvocationIdentity {
  status: NodeExecutionStatus;
  firstSeq: number;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  parts: InvocationPart[];
  output?: Record<string, unknown>;
  error?: string;
  taskId?: string;
  contextId?: string;
}

export interface CollaborationState extends CollaborationPlan {
  status: 'running' | 'succeeded' | 'failed' | 'cancelled';
  firstSeq: number;
  error?: string;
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
  /** Optional for persisted pre-v2 snapshots. */
  invocations?: Record<string, InvocationState>;
  /** Lightweight transitions (no streaming deltas) for incremental presentation. */
  transitions?: ExecutionEvent[];
  groups?: Record<string, CollaborationState>;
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
