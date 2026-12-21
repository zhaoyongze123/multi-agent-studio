import { z } from 'zod';

export const MAX_PREVIEW_TEXT_CHARS = 2048;
export const MAX_INPUT_SUMMARY_CHARS = 4096;

export function truncatePreviewText(
  text: string | undefined,
  maxChars = MAX_PREVIEW_TEXT_CHARS,
): string | undefined {
  if (typeof text !== 'string') return undefined;
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…`;
}

export function truncateInputSummary(
  input: Record<string, unknown> | undefined,
  maxChars = MAX_INPUT_SUMMARY_CHARS,
): Record<string, unknown> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  try {
    const serialized = JSON.stringify(input);
    if (serialized.length <= maxChars) return input;
  } catch {
    return { _truncated: true };
  }
  const summary: Record<string, unknown> = {};
  let used = 2;
  for (const [key, value] of Object.entries(input)) {
    const budget = Math.max(64, maxChars - used);
    if (budget <= 64) {
      summary._truncated = true;
      break;
    }
    if (typeof value === 'string') {
      const clipped = value.length > 512 ? `${value.slice(0, 512)}…` : value;
      summary[key] = clipped;
      used += key.length + clipped.length + 6;
      continue;
    }
    try {
      const raw = JSON.stringify(value);
      if (raw.length <= Math.min(1024, budget)) {
        summary[key] = value;
        used += key.length + raw.length + 4;
      } else {
        summary[key] = `${raw.slice(0, 512)}…`;
        summary._truncated = true;
        used += key.length + 520;
      }
    } catch {
      summary[key] = '[unserializable]';
      used += key.length + 20;
    }
  }
  return summary;
}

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

export const ArtifactRefSchema = z.object({
  artifactId: z.string().min(1),
  runId: z.string().min(1),
  nodeId: z.string().min(1),
  attempt: z.number().int().positive(),
  name: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  version: z.number().int().nonnegative(),
  previewText: z.string().optional(),
  invocationId: z.string().min(1).optional(),
});

export const HumanTaskFormFieldSchema = z.object({
  key: z.string(),
  type: z.string(),
  required: z.boolean().optional(),
  description: z.string().optional(),
});

const contentIdentity = {
  invocationId: z.string().min(1),
  partId: z.string().min(1),
};

const ScopedOutputDeltaPayloadSchema = z
  .object({ ...contentIdentity, delta: z.string() })
  .passthrough();
const LegacyOutputDeltaPayloadSchema = z
  .object({
    invocationId: z.undefined().optional(),
    partId: z.undefined().optional(),
    delta: z.string().optional(),
  })
  .passthrough();

const ScopedToolStartedPayloadSchema = z
  .object({
    ...contentIdentity,
    callId: z.string().min(1),
    toolName: z.string().min(1),
  })
  .passthrough();
const LegacyToolStartedPayloadSchema = z
  .object({
    invocationId: z.undefined().optional(),
    partId: z.undefined().optional(),
    callId: z.string().optional(),
    toolName: z.string().optional(),
  })
  .passthrough();

const ScopedToolCompletedPayloadSchema = z
  .object({
    ...contentIdentity,
    callId: z.string().min(1),
    summary: z.string().optional(),
    failed: z.boolean().optional(),
  })
  .passthrough();
const LegacyToolCompletedPayloadSchema = z
  .object({
    invocationId: z.undefined().optional(),
    partId: z.undefined().optional(),
    callId: z.string().optional(),
    summary: z.string().optional(),
    failed: z.boolean().optional(),
  })
  .passthrough();

const ScopedArtifactRefSchema = ArtifactRefSchema.extend({
  invocationId: z.string().min(1),
});
const ScopedArtifactCreatedPayloadSchema = z
  .object({
    ...contentIdentity,
    artifact: ScopedArtifactRefSchema,
  })
  .passthrough();
const LegacyArtifactCreatedPayloadSchema = z
  .object({
    invocationId: z.undefined().optional(),
    partId: z.undefined().optional(),
    artifact: ArtifactRefSchema.optional(),
  })
  .passthrough();

const BaseEnvelope = {
  eventId: z.string().min(1),
  runId: z.string().min(1),
  seq: z.number().int().min(1),
  timestamp: z.string(),
  nodeId: z.string().optional(),
  attempt: z.number().int().min(1).optional(),
  branchKey: z.string().optional(),
};

const RawExecutionEventUnionSchema = z.discriminatedUnion('type', [
  z.object({
    ...BaseEnvelope,
    type: z.literal('workflow.started'),
    payload: z.object({ input: z.record(z.unknown()).optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('workflow.completed'),
    payload: z.object({ output: z.record(z.unknown()).optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('workflow.failed'),
    payload: z.object({ error: z.string().optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('workflow.cancelling'),
    payload: z.object({ requestedBy: z.string().optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('workflow.cancel_failed'),
    payload: z.object({ error: z.string().optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('workflow.cancelled'),
    payload: z
      .object({ reason: z.string().optional(), error: z.string().optional() })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.queued'),
    payload: z.record(z.unknown()).default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.started'),
    payload: z
      .object({
        sessionCode: z.string().optional(),
        input: z.record(z.unknown()).optional(),
      })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.retrying'),
    payload: z
      .object({
        attempt: z.number().int().optional(),
        techAttempt: z.number().int().optional(),
        reason: z.string().optional(),
        error: z.string().optional(),
      })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.output.delta'),
    payload: z.union([ScopedOutputDeltaPayloadSchema, LegacyOutputDeltaPayloadSchema]),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.tool.started'),
    payload: z.union([ScopedToolStartedPayloadSchema, LegacyToolStartedPayloadSchema]),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.tool.completed'),
    payload: z.union([ScopedToolCompletedPayloadSchema, LegacyToolCompletedPayloadSchema]),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.completed'),
    payload: z
      .object({
        output: z.record(z.unknown()).optional(),
        durationMs: z.number().optional(),
        usage: z.record(z.unknown()).optional(),
      })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.failed'),
    payload: z.object({ error: z.string().optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('node.skipped'),
    payload: z.object({ reason: z.string().optional() }).passthrough().default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('edge.traversed'),
    payload: z
      .object({
        edgeId: z.string().optional(),
        fromNodeId: z.string().optional(),
        toNodeId: z.string().optional(),
        branchKey: z.string().optional(),
        label: z.string().optional(),
        isRework: z.boolean().optional(),
        groupId: z.string().optional(),
      })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('human.waiting'),
    payload: z
      .object({
        taskId: z.string().optional(),
        nodeLabel: z.string().optional(),
        prompt: z.string().optional(),
        formSchema: z.array(HumanTaskFormFieldSchema).optional(),
        context: z.record(z.unknown()).optional(),
      })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('human.resolved'),
    payload: z
      .object({
        taskId: z.string().optional(),
        response: z.record(z.unknown()).optional(),
        resolvedBy: z.string().optional(),
      })
      .passthrough()
      .default({}),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('artifact.created'),
    payload: z.union([ScopedArtifactCreatedPayloadSchema, LegacyArtifactCreatedPayloadSchema]),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('invocation.started'),
    payload: z
      .object({
        invocation: InvocationIdentitySchema,
        input: z.record(z.unknown()).optional(),
      })
      .passthrough(),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('invocation.accepted'),
    payload: z
      .object({
        invocationId: z.string().min(1),
        taskId: z.string().min(1),
        contextId: z.string().min(1),
      })
      .passthrough(),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('invocation.completed'),
    payload: z
      .object({
        invocationId: z.string().min(1),
        output: z.record(z.unknown()),
        durationMs: z.number().nonnegative(),
        taskId: z.string().optional(),
        contextId: z.string().optional(),
      })
      .passthrough(),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('invocation.failed'),
    payload: z.object({ invocationId: z.string().min(1), error: z.string() }).passthrough(),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('invocation.cancelled'),
    payload: z.object({ invocationId: z.string().min(1), error: z.string() }).passthrough(),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('group.started'),
    payload: CollaborationPlanSchema,
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('group.completed'),
    payload: z.object({ groupId: z.string().min(1) }).passthrough(),
  }),
  z.object({
    ...BaseEnvelope,
    type: z.literal('group.failed'),
    payload: z.object({ groupId: z.string().min(1), error: z.string() }).passthrough(),
  }),
]);

export const ExecutionEventSchema = RawExecutionEventUnionSchema.superRefine((event, ctx) => {
  if (
    event.type === 'artifact.created' &&
    typeof event.payload.invocationId === 'string' &&
    event.payload.artifact
  ) {
    const artifact = event.payload.artifact;
    if (
      artifact.invocationId !== event.payload.invocationId ||
      artifact.runId !== event.runId ||
      artifact.nodeId !== event.nodeId ||
      artifact.attempt !== event.attempt
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['payload', 'artifact'],
        message: 'Artifact identity must match its execution event',
      });
    }
  }
});

export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;
export type ExecutionEventOf<T extends ExecutionEventType> = Extract<ExecutionEvent, { type: T }>;

/**
 * Legacy-compatible event upcaster: normalizes historical persisted DB rows
 * (null envelope fields, missing payload object, non-string timestamp) into
 * strict v2 ExecutionEvent objects before validation/reduction.
 */
export function upcastExecutionEvent(raw: unknown): ExecutionEvent {
  if (!raw || typeof raw !== 'object') {
    return ExecutionEventSchema.parse(raw);
  }
  const obj = raw as Record<string, unknown>;
  const normalized: Record<string, unknown> = {
    ...obj,
    nodeId: obj.nodeId == null ? undefined : obj.nodeId,
    attempt: obj.attempt == null ? undefined : obj.attempt,
    branchKey: obj.branchKey == null ? undefined : obj.branchKey,
    timestamp:
      obj.timestamp instanceof Date ? obj.timestamp.toISOString() : String(obj.timestamp ?? ''),
    payload: obj.payload && typeof obj.payload === 'object' ? obj.payload : {},
  };
  return ExecutionEventSchema.parse(normalized);
}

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
  durationMs?: number;
  summary?: string;
  connectorId?: string;
  args?: Record<string, unknown>;
  result?: unknown;
  error?: string;
}

export interface NodeAttemptDto {
  attempt: number;
  status: NodeExecutionStatus;
  firstSeq?: number;
  lastSeq?: number;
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

export interface EdgeTransitionRecord {
  seq: number;
  timestamp: string;
  edgeId: string;
  fromNodeId?: string;
  toNodeId?: string;
  branchKey?: string;
  label?: string;
  isRework?: boolean;
  groupId?: string;
  nodeId?: string;
  attempt?: number;
}

export type InvocationPart =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'tool'; id: string; tool: NodeToolCallDto }
  | { kind: 'artifact'; id: string; artifact: ArtifactRefDto };

export interface InvocationState extends InvocationIdentity {
  status: NodeExecutionStatus;
  firstSeq: number;
  lastSeq: number;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  input?: Record<string, unknown>;
  parts: InvocationPart[];
  output?: Record<string, unknown>;
  error?: string;
  taskId?: string;
  contextId?: string;
}

export interface CollaborationState extends CollaborationPlan {
  status: 'running' | 'succeeded' | 'failed' | 'cancelled';
  firstSeq: number;
  lastSeq?: number;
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
  seq?: number;
}

export interface RunUsageSummary {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedTokens: number;
  credits: number;
  partial: boolean;
  invocationsWithUsage: number;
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
  usage?: RunUsageSummary;
  /** Optional for persisted pre-v2 snapshots. */
  invocations?: Record<string, InvocationState>;
  /** Structured edge transition history (replaces legacy raw transitions). */
  edgeTransitions?: EdgeTransitionRecord[];
  /** Materialized human tasks keyed by taskId (or fallback node+attempt key for legacy). */
  humanTasks?: Record<string, HumanTaskDto>;
  /** @deprecated Legacy pre-v2 raw transition events; auto-migrated by upcastRunSnapshot(). */
  transitions?: ExecutionEvent[];
  groups?: Record<string, CollaborationState>;
  /** Historical identity snapshot captured at execution time so later avatar/name edits or agent archival never mutate past records. */
  actorSnapshots?: Record<
    string,
    {
      id: string;
      name: string;
      summary?: string;
      avatar?: {
        kind: 'preset' | 'image';
        presetIcon?: string;
        colorTone?: 'slate' | 'blue' | 'indigo' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose';
        imageUrl?: string;
      } | null;
      version?: number | null;
      source?: string;
    }
  >;
  output?: Record<string, unknown>;
  error?: string;
}

/**
 * Legacy-compatible snapshot upcaster: backfills `lastSeq` on invocations and
 * migrates legacy `transitions` into structured `edgeTransitions` & `humanTasks`.
 */
export function upcastRunSnapshot(snapshot: RunSnapshot): RunSnapshot {
  let invocations = snapshot.invocations;
  if (invocations) {
    let changed = false;
    const nextInvocations: Record<string, InvocationState> = {};
    for (const [id, inv] of Object.entries(invocations)) {
      if (typeof inv.lastSeq !== 'number') {
        changed = true;
        nextInvocations[id] = { ...inv, lastSeq: inv.firstSeq };
      } else {
        nextInvocations[id] = inv;
      }
    }
    if (changed) {
      invocations = nextInvocations;
    }
  }

  let edgeTransitions = snapshot.edgeTransitions;
  let humanTasks = snapshot.humanTasks;

  if (snapshot.transitions && snapshot.transitions.length > 0 && (!edgeTransitions || !humanTasks)) {
    const derivedEdges: EdgeTransitionRecord[] = edgeTransitions ? [...edgeTransitions] : [];
    const derivedHumanTasks: Record<string, HumanTaskDto> = humanTasks ? { ...humanTasks } : {};

    for (const rawEv of snapshot.transitions) {
      const p = (rawEv.payload ?? {}) as Record<string, unknown>;
      if (rawEv.type === 'edge.traversed' && typeof p.edgeId === 'string' && !edgeTransitions) {
        derivedEdges.push({
          seq: rawEv.seq,
          timestamp: rawEv.timestamp,
          edgeId: p.edgeId,
          fromNodeId: typeof p.fromNodeId === 'string' ? p.fromNodeId : undefined,
          toNodeId: typeof p.toNodeId === 'string' ? p.toNodeId : undefined,
          branchKey: typeof p.branchKey === 'string' ? p.branchKey : rawEv.branchKey,
          label: typeof p.label === 'string' ? p.label : undefined,
          isRework: typeof p.isRework === 'boolean' ? p.isRework : undefined,
          groupId: typeof p.groupId === 'string' ? p.groupId : undefined,
          nodeId: rawEv.nodeId,
          attempt: rawEv.attempt,
        });
      } else if (rawEv.type === 'human.waiting' && rawEv.nodeId && !humanTasks) {
        const attempt = rawEv.attempt ?? 1;
        const taskId =
          typeof p.taskId === 'string' && p.taskId.length > 0
            ? p.taskId
            : `${rawEv.runId}:${rawEv.nodeId}:${attempt}`;
        derivedHumanTasks[taskId] = {
          taskId,
          runId: rawEv.runId,
          nodeId: rawEv.nodeId,
          nodeLabel: typeof p.nodeLabel === 'string' ? p.nodeLabel : rawEv.nodeId,
          attempt,
          status: 'pending',
          prompt: typeof p.prompt === 'string' ? p.prompt : '等待人工确认',
          formSchema: Array.isArray(p.formSchema)
            ? (p.formSchema as HumanTaskDto['formSchema'])
            : [],
          context:
            p.context && typeof p.context === 'object'
              ? (p.context as Record<string, unknown>)
              : {},
          createdAt: rawEv.timestamp,
          seq: rawEv.seq,
        };
      } else if (rawEv.type === 'human.resolved' && !humanTasks) {
        const attempt = rawEv.attempt ?? 1;
        const taskId =
          typeof p.taskId === 'string' && p.taskId.length > 0
            ? p.taskId
            : rawEv.nodeId
              ? `${rawEv.runId}:${rawEv.nodeId}:${attempt}`
              : undefined;
        const existing =
          (taskId ? derivedHumanTasks[taskId] : undefined) ??
          Object.values(derivedHumanTasks).find(
            (t) => t.nodeId === rawEv.nodeId && t.attempt === attempt,
          );
        if (existing) {
          derivedHumanTasks[existing.taskId] = {
            ...existing,
            status: 'resolved',
            response:
              p.response && typeof p.response === 'object'
                ? (p.response as Record<string, unknown>)
                : undefined,
            resolvedAt: rawEv.timestamp,
          };
        }
      }
    }
    edgeTransitions = derivedEdges;
    humanTasks = derivedHumanTasks;
  }

  if (
    invocations === snapshot.invocations &&
    edgeTransitions === snapshot.edgeTransitions &&
    humanTasks === snapshot.humanTasks
  ) {
    return snapshot;
  }

  return {
    ...snapshot,
    invocations,
    edgeTransitions,
    humanTasks,
  };
}
