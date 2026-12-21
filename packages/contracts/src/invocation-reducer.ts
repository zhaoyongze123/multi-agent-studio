import type {
  ArtifactRefDto,
  ExecutionEvent,
  InvocationState,
  NodeExecutionStatus,
  RunSnapshot,
} from './events.js';

const TERMINAL_NODE_STATUSES: ReadonlyArray<NodeExecutionStatus> = [
  'succeeded',
  'failed',
  'cancelled',
  'skipped',
];

function isTerminalStatus(status: NodeExecutionStatus): boolean {
  return TERMINAL_NODE_STATUSES.includes(status);
}

/**
 * Invocation state is independent of node status: a supervisor may have multiple
 * active children under one node. Only copy the affected invocation and part.
 */
export function reduceInvocationEvent(next: RunSnapshot, event: ExecutionEvent): void {
  if (
    ['completed', 'failed', 'cancelled'].includes(next.status) &&
    !event.type.startsWith('workflow.')
  ) {
    return;
  }

  if (event.type === 'group.started') {
    const plan = event.payload;
    if (next.groups?.[plan.groupId]) return;
    next.groups = {
      ...next.groups,
      [plan.groupId]: { ...plan, status: 'running', firstSeq: event.seq, lastSeq: event.seq },
    };
    const invocations = { ...next.invocations };
    for (const member of plan.members) {
      invocations[member.invocationId] ??= {
        ...member,
        status: 'queued',
        firstSeq: event.seq,
        lastSeq: event.seq,
        parts: [],
      };
    }
    next.invocations = invocations;
    return;
  }

  if (event.type === 'group.completed' || event.type === 'group.failed') {
    const id = event.payload.groupId;
    const existing = next.groups?.[id];
    if (existing?.status === 'running') {
      next.groups = {
        ...next.groups,
        [id]: {
          ...existing,
          status: event.type === 'group.completed' ? 'succeeded' : 'failed',
          lastSeq: event.seq,
          error: event.type === 'group.failed' ? event.payload.error : undefined,
        },
      };
      // A serial group may stop before all planned calls are scheduled.
      if (event.type === 'group.failed') {
        const invocations = { ...next.invocations };
        for (const member of existing.members) {
          const state = invocations[member.invocationId];
          if (state?.status === 'queued') {
            invocations[member.invocationId] = {
              ...state,
              status: 'skipped',
              lastSeq: event.seq,
            };
          }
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
    if (next.invocations) {
      const invocations = { ...next.invocations };
      for (const [id, inv] of Object.entries(invocations)) {
        if (!isTerminalStatus(inv.status)) {
          let convergedStatus: NodeExecutionStatus;
          if (event.type === 'workflow.cancelled') {
            convergedStatus = 'cancelled';
          } else if (event.type === 'workflow.completed') {
            convergedStatus = inv.status === 'queued' ? 'skipped' : 'cancelled';
          } else {
            convergedStatus = inv.status === 'queued' ? 'skipped' : 'failed';
          }
          invocations[id] = {
            ...inv,
            status: convergedStatus,
            lastSeq: event.seq,
            finishedAt: inv.finishedAt ?? event.timestamp,
          };
        }
      }
      next.invocations = invocations;
    }

    if (next.groups) {
      const groups = { ...next.groups };
      for (const [id, group] of Object.entries(groups)) {
        if (group.status === 'running') {
          let convergedGroupStatus: 'succeeded' | 'failed' | 'cancelled';
          if (event.type === 'workflow.cancelled') {
            convergedGroupStatus = 'cancelled';
          } else if (event.type === 'workflow.completed') {
            const hasFailedMember = group.members.some(
              (m) => next.invocations?.[m.invocationId]?.status === 'failed',
            );
            convergedGroupStatus = hasFailedMember ? 'failed' : 'succeeded';
          } else {
            convergedGroupStatus = 'failed';
          }
          groups[id] = {
            ...group,
            status: convergedGroupStatus,
            lastSeq: event.seq,
          };
        }
      }
      next.groups = groups;
    }
    return;
  }

  if (['completed', 'failed', 'cancelled'].includes(next.status)) return;

  if (event.type === 'invocation.started') {
    const identity = event.payload.invocation;
    const existing = next.invocations?.[identity.invocationId];
    if (existing && existing.status !== 'queued') return;
    next.invocations = {
      ...next.invocations,
      [identity.invocationId]: {
        ...identity,
        firstSeq: existing?.firstSeq ?? event.seq,
        lastSeq: event.seq,
        status: 'running',
        startedAt: event.timestamp,
        input: event.payload.input ?? existing?.input,
        parts: [],
      },
    };
    return;
  }

  const invocationId =
    'invocationId' in event.payload && typeof event.payload.invocationId === 'string'
      ? event.payload.invocationId
      : undefined;
  if (!invocationId) return;

  const existing = next.invocations?.[invocationId];
  if (!existing) return;

  // Allow queued -> cancelled transition (e.g., cancelling unstarted parallel/serial members).
  if (event.type === 'invocation.cancelled') {
    if (existing.status !== 'running' && existing.status !== 'queued') return;
    next.invocations = {
      ...next.invocations,
      [existing.invocationId]: {
        ...existing,
        status: 'cancelled',
        error: event.payload.error,
        lastSeq: event.seq,
        finishedAt: event.timestamp,
      },
    };
    return;
  }

  if (existing.status !== 'running') return;

  const inv: InvocationState = { ...existing, lastSeq: event.seq };
  switch (event.type) {
    case 'invocation.accepted':
      inv.taskId = event.payload.taskId;
      inv.contextId = event.payload.contextId;
      break;
    case 'invocation.completed':
      inv.status = 'succeeded';
      inv.output = event.payload.output;
      inv.durationMs = event.payload.durationMs;
      inv.taskId = event.payload.taskId ?? inv.taskId;
      inv.contextId = event.payload.contextId ?? inv.contextId;
      inv.finishedAt = event.timestamp;
      break;
    case 'invocation.failed':
      inv.status = 'failed';
      inv.error = event.payload.error;
      inv.finishedAt = event.timestamp;
      break;
    case 'node.output.delta': {
      const partId = event.payload.partId;
      if (!partId) return;
      const last = existing.parts.at(-1);
      inv.parts = [...existing.parts];
      if (last?.kind === 'text' && last.id === partId) {
        inv.parts[inv.parts.length - 1] = {
          ...last,
          text: last.text + (event.payload.delta ?? ''),
        };
      } else {
        inv.parts.push({ kind: 'text', id: partId, text: event.payload.delta ?? '' });
      }
      break;
    }
    case 'node.tool.started': {
      const partId = event.payload.partId;
      if (!partId || existing.parts.some((part) => part.id === partId)) return;
      const payloadRec = event.payload as Record<string, unknown>;
      inv.parts = [
        ...existing.parts,
        {
          kind: 'tool',
          id: partId,
          tool: {
            callId: event.payload.callId ?? event.eventId,
            toolName: event.payload.toolName ?? 'tool',
            status: 'running',
            startedAt: event.timestamp,
            ...(typeof payloadRec.connectorId === 'string'
              ? { connectorId: payloadRec.connectorId }
              : {}),
            ...(payloadRec.args && typeof payloadRec.args === 'object'
              ? { args: payloadRec.args as Record<string, unknown> }
              : {}),
          },
        },
      ];
      break;
    }
    case 'node.tool.completed': {
      const partId = event.payload.partId;
      if (!partId) return;
      const payloadRec = event.payload as Record<string, unknown>;
      inv.parts = existing.parts.map((part) =>
        part.kind === 'tool' && part.id === partId
          ? {
              ...part,
              tool: {
                ...part.tool,
                status: event.payload.failed ? 'failed' : 'completed',
                summary: event.payload.summary,
                finishedAt: event.timestamp,
                ...(typeof payloadRec.durationMs === 'number'
                  ? { durationMs: payloadRec.durationMs }
                  : {}),
                ...(payloadRec.result !== undefined ? { result: payloadRec.result } : {}),
                ...(typeof payloadRec.error === 'string' ? { error: payloadRec.error } : {}),
              },
            }
          : part,
      );
      break;
    }
    case 'artifact.created': {
      const partId = event.payload.partId;
      const artifact = event.payload.artifact as ArtifactRefDto | undefined;
      if (!partId || !artifact || existing.parts.some((part) => part.id === partId)) return;
      inv.parts = [...existing.parts, { kind: 'artifact', id: partId, artifact }];
      break;
    }
    default:
      return;
  }

  next.invocations = { ...next.invocations, [inv.invocationId]: inv };
}
