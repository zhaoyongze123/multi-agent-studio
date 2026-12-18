import type {
  ArtifactRefDto,
  CollaborationPlan,
  ExecutionEvent,
  InvocationIdentity,
  InvocationState,
  RunSnapshot,
} from './events.js';

const terminal = ['succeeded', 'failed', 'cancelled', 'skipped'];

/** Invocation state is independent of node status: a supervisor may have multiple
 * active children under one node. Only copy the affected invocation and part. */
export function reduceInvocationEvent(next: RunSnapshot, event: ExecutionEvent): void {
  const p = event.payload;
  if (
    ['completed', 'failed', 'cancelled'].includes(next.status) &&
    !event.type.startsWith('workflow.')
  )
    return;
  if (event.type === 'group.started') {
    const plan = p as unknown as CollaborationPlan;
    if (next.groups?.[plan.groupId]) return;
    next.groups = {
      ...next.groups,
      [plan.groupId]: { ...plan, status: 'running', firstSeq: event.seq },
    };
    const invocations = { ...next.invocations };
    for (const member of plan.members) {
      invocations[member.invocationId] ??= {
        ...member,
        status: 'queued',
        firstSeq: event.seq,
        parts: [],
      };
    }
    next.invocations = invocations;
    return;
  }
  if (event.type === 'group.completed' || event.type === 'group.failed') {
    const id = String(p.groupId);
    const existing = next.groups?.[id];
    if (existing?.status === 'running') {
      next.groups = {
        ...next.groups,
        [id]: {
          ...existing,
          status: event.type === 'group.completed' ? 'succeeded' : 'failed',
          error: typeof p.error === 'string' ? p.error : undefined,
        },
      };
      // A serial group may stop before all planned calls are scheduled.
      if (event.type === 'group.failed') {
        const invocations = { ...next.invocations };
        for (const member of existing.members) {
          const state = invocations[member.invocationId];
          if (state?.status === 'queued')
            invocations[member.invocationId] = { ...state, status: 'skipped' };
        }
        next.invocations = invocations;
      }
    }
    return;
  }
  if (
    event.type === 'workflow.cancelled' ||
    event.type === 'workflow.failed' ||
    event.type === 'workflow.completed'
  ) {
    const invocations = { ...next.invocations };
    for (const [id, inv] of Object.entries(invocations)) {
      if (!terminal.includes(inv.status)) {
        invocations[id] = {
          ...inv,
          status: event.type === 'workflow.cancelled' ? 'cancelled' : 'failed',
          finishedAt: event.timestamp,
        };
      }
    }
    const groups = { ...next.groups };
    for (const [id, group] of Object.entries(groups)) {
      if (group.status === 'running')
        groups[id] = {
          ...group,
          status: event.type === 'workflow.cancelled' ? 'cancelled' : 'failed',
        };
    }
    next.invocations = invocations;
    next.groups = groups;
    return;
  }
  if (['completed', 'failed', 'cancelled'].includes(next.status)) return;
  if (event.type === 'invocation.started') {
    const identity = p.invocation as InvocationIdentity;
    const existing = next.invocations?.[identity.invocationId];
    if (existing && existing.status !== 'queued') return;
    next.invocations = {
      ...next.invocations,
      [identity.invocationId]: {
        ...identity,
        firstSeq: existing?.firstSeq ?? event.seq,
        status: 'running',
        startedAt: event.timestamp,
        parts: [],
      },
    };
    return;
  }
  if (typeof p.invocationId !== 'string') return;
  const existing = next.invocations?.[p.invocationId];
  if (!existing || existing.status !== 'running') return;
  const inv: InvocationState = { ...existing };
  switch (event.type) {
    case 'invocation.accepted':
      inv.taskId = String(p.taskId);
      inv.contextId = String(p.contextId);
      break;
    case 'invocation.completed':
      inv.status = 'succeeded';
      inv.output = p.output as Record<string, unknown>;
      inv.durationMs = p.durationMs as number;
      inv.taskId = p.taskId as string | undefined;
      inv.contextId = p.contextId as string | undefined;
      inv.finishedAt = event.timestamp;
      break;
    case 'invocation.failed':
    case 'invocation.cancelled':
      inv.status = event.type === 'invocation.cancelled' ? 'cancelled' : 'failed';
      inv.error = String(p.error);
      inv.finishedAt = event.timestamp;
      break;
    case 'node.output.delta': {
      const last = existing.parts.at(-1);
      inv.parts = [...existing.parts];
      if (last?.kind === 'text' && last.id === p.partId) {
        inv.parts[inv.parts.length - 1] = { ...last, text: last.text + String(p.delta ?? '') };
      } else {
        inv.parts.push({ kind: 'text', id: String(p.partId), text: String(p.delta ?? '') });
      }
      break;
    }
    case 'node.tool.started':
      if (existing.parts.some((part) => part.id === p.partId)) return;
      inv.parts = [
        ...existing.parts,
        {
          kind: 'tool',
          id: String(p.partId),
          tool: {
            callId: String(p.callId),
            toolName: String(p.toolName),
            status: 'running',
            startedAt: event.timestamp,
          },
        },
      ];
      break;
    case 'node.tool.completed':
      inv.parts = existing.parts.map((part) =>
        part.kind === 'tool' && part.id === p.partId
          ? {
              ...part,
              tool: {
                ...part.tool,
                status: p.failed ? 'failed' : 'completed',
                summary: typeof p.summary === 'string' ? p.summary : undefined,
                finishedAt: event.timestamp,
              },
            }
          : part,
      );
      break;
    case 'artifact.created':
      if (existing.parts.some((part) => part.id === p.partId)) return;
      inv.parts = [
        ...existing.parts,
        { kind: 'artifact', id: String(p.partId), artifact: p.artifact as ArtifactRefDto },
      ];
      break;
    default:
      return;
  }
  next.invocations = { ...next.invocations, [inv.invocationId]: inv };
}
