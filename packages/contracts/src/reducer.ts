import { reduceInvocationEvent } from './invocation-reducer.js';
import type {
  ArtifactRefDto,
  EdgeTransitionRecord,
  ExecutionEvent,
  HumanTaskDto,
  InvocationState,
  NodeAttemptDto,
  NodeExecutionStatus,
  NodeRuntimeState,
  RunSnapshot,
} from './events.js';

const TERMINAL_NODE_STATUSES: ReadonlyArray<NodeExecutionStatus> = [
  'succeeded',
  'failed',
  'cancelled',
  'skipped',
];

export function createInitialSnapshot(
  runId: string,
  workflowId: string,
  workflowVersionId: string,
): RunSnapshot {
  return {
    runId,
    workflowId,
    workflowVersionId,
    status: 'pending',
    appliedSeq: 0,
    nodes: {},
    edges: {},
    artifacts: [],
    edgeTransitions: [],
    humanTasks: {},
  };
}

function cloneNode(baseNode: NodeRuntimeState, timestamp: string): NodeRuntimeState {
  return {
    ...baseNode,
    attempts: baseNode.attempts.map((a) => ({
      ...a,
      toolCalls: a.toolCalls.map((tool) => ({ ...tool })),
      artifacts: [...a.artifacts],
    })),
    lastUpdatedAt: timestamp,
  };
}

function ensureNode(snapshot: RunSnapshot, nodeId: string): NodeRuntimeState {
  const existing = snapshot.nodes[nodeId];
  if (existing) return existing;
  const created: NodeRuntimeState = {
    nodeId,
    status: 'pending',
    currentAttempt: 0,
    attempts: [],
  };
  snapshot.nodes[nodeId] = created;
  return created;
}

function ensureAttempt(node: NodeRuntimeState, attemptNum: number): NodeAttemptDto {
  let attempt = node.attempts.find((a) => a.attempt === attemptNum);
  if (!attempt) {
    attempt = {
      attempt: attemptNum,
      status: 'pending',
      streamingText: '',
      toolCalls: [],
      artifacts: [],
    };
    node.attempts.push(attempt);
  }
  return attempt;
}

/**
 * Mirrors invocation state cleanly into `snapshot.nodes[nodeId].attempts` so
 * node-centric views stay consistent with scoped invocations, while preserving
 * the invariant that supervisor member streams never interleave text/toolCalls
 * inside the parent node attempt.
 */
function syncNodeSummaryFromInvocation(
  next: RunSnapshot,
  inv: InvocationState,
  event: ExecutionEvent,
): void {
  const baseNode = ensureNode(next, inv.nodeId);
  const node = cloneNode(baseNode, event.timestamp);
  const attempt = ensureAttempt(node, inv.attempt);
  node.currentAttempt = Math.max(node.currentAttempt, inv.attempt);
  attempt.firstSeq ??= inv.firstSeq;
  attempt.lastSeq = Math.max(attempt.lastSeq ?? 0, inv.lastSeq);

  if (inv.role === 'agent') {
    if (inv.input && !attempt.input) {
      attempt.input = inv.input;
    }
    if (inv.startedAt && !attempt.startedAt) {
      attempt.startedAt = inv.startedAt;
    }
    if (event.type === 'node.output.delta') {
      attempt.streamingText = inv.parts
        .filter((p): p is Extract<InvocationState['parts'][number], { kind: 'text' }> => p.kind === 'text')
        .map((p) => p.text)
        .join('');
    } else if (event.type === 'node.tool.started' || event.type === 'node.tool.completed') {
      attempt.toolCalls = inv.parts
        .filter((p): p is Extract<InvocationState['parts'][number], { kind: 'tool' }> => p.kind === 'tool')
        .map((p) => ({ ...p.tool }));
    } else if (event.type === 'invocation.started' && node.status === 'pending') {
      node.status = 'running';
      attempt.status = 'running';
    } else if (event.type === 'invocation.completed') {
      if (inv.output && !attempt.output) attempt.output = inv.output;
      if (inv.durationMs !== undefined && attempt.durationMs === undefined) {
        attempt.durationMs = inv.durationMs;
      }
    } else if (event.type === 'invocation.failed' && !attempt.error) {
      attempt.error = inv.error;
    } else if (event.type === 'invocation.cancelled' && !TERMINAL_NODE_STATUSES.includes(attempt.status)) {
      attempt.status = 'cancelled';
      attempt.error = inv.error;
      attempt.finishedAt = event.timestamp;
      if (node.currentAttempt === inv.attempt) {
        node.status = 'cancelled';
      }
    }
  } else if (inv.role === 'supervisor') {
    if (inv.input && !attempt.input) {
      attempt.input = inv.input;
    }
    if (event.type === 'invocation.started' && node.status === 'pending') {
      node.status = 'running';
      attempt.status = 'running';
      attempt.startedAt ??= event.timestamp;
    }
  }

  // Mirror artifacts from any invocation (agent / supervisor / member) into node attempt, deduplicated.
  if (event.type === 'artifact.created' && event.payload.artifact) {
    const artifact = event.payload.artifact as ArtifactRefDto;
    if (!attempt.artifacts.some((a) => a.artifactId === artifact.artifactId)) {
      attempt.artifacts.push(artifact);
    }
  }

  next.nodes[inv.nodeId] = node;
}

function convergeDanglingNodes(
  next: RunSnapshot,
  workflowEventType: 'workflow.completed' | 'workflow.failed' | 'workflow.cancelled',
  timestamp: string,
): void {
  for (const [nodeId, baseNode] of Object.entries(next.nodes)) {
    const hasDanglingAttempt = baseNode.attempts.some(
      (a) => !TERMINAL_NODE_STATUSES.includes(a.status) && a.status !== 'pending',
    );
    const nodeIsDangling =
      !TERMINAL_NODE_STATUSES.includes(baseNode.status) && baseNode.status !== 'pending';
    if (!hasDanglingAttempt && !nodeIsDangling) continue;

    const converged: NodeExecutionStatus =
      workflowEventType === 'workflow.cancelled'
        ? 'cancelled'
        : workflowEventType === 'workflow.completed'
          ? 'cancelled'
          : 'failed';
    const node = cloneNode(baseNode, timestamp);
    for (const attempt of node.attempts) {
      if (!TERMINAL_NODE_STATUSES.includes(attempt.status) && attempt.status !== 'pending') {
        attempt.status = attempt.status === 'queued' && workflowEventType !== 'workflow.cancelled'
          ? 'skipped'
          : converged;
        attempt.finishedAt ??= timestamp;
      }
    }
    if (nodeIsDangling) {
      node.status =
        baseNode.status === 'queued' && workflowEventType !== 'workflow.cancelled'
          ? 'skipped'
          : converged;
    }
    next.nodes[nodeId] = node;
  }
}

/**
 * 纯函数归约器：前后端（SSE Live、快照生成、历史 Replay）共用同一份状态机归约逻辑。
 */
export function reduceExecutionEvent(prev: RunSnapshot, event: ExecutionEvent): RunSnapshot {
  if (event.runId !== prev.runId || event.seq <= prev.appliedSeq) {
    return prev;
  }

  if (['completed', 'failed', 'cancelled'].includes(prev.status)) {
    return { ...prev, appliedSeq: event.seq };
  }

  const next: RunSnapshot = {
    ...prev,
    appliedSeq: event.seq,
    nodes: { ...prev.nodes },
    edges: { ...prev.edges },
    artifacts: [...prev.artifacts],
  };

  switch (event.type) {
    case 'workflow.started':
      next.status = 'running';
      next.startedAt = event.timestamp;
      break;
    case 'workflow.completed':
      next.status = 'completed';
      next.finishedAt = event.timestamp;
      if (event.payload.output) {
        next.output = event.payload.output;
      }
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      convergeDanglingNodes(next, 'workflow.completed', event.timestamp);
      break;
    case 'workflow.failed':
      next.status = 'failed';
      next.finishedAt = event.timestamp;
      next.error = event.payload.error ?? 'Workflow failed';
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      convergeDanglingNodes(next, 'workflow.failed', event.timestamp);
      break;
    case 'workflow.cancelling':
      next.status = 'cancelling';
      break;
    case 'workflow.cancel_failed':
      next.status = 'cancel_failed';
      next.error = event.payload.error ?? 'Workflow cancel failed';
      break;
    case 'workflow.cancelled':
      next.status = 'cancelled';
      next.finishedAt = event.timestamp;
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      convergeDanglingNodes(next, 'workflow.cancelled', event.timestamp);
      break;
    case 'edge.traversed': {
      const edgeId = event.payload.edgeId;
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active && k !== edgeId && !event.payload.groupId) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      if (edgeId) {
        const prevEdge = next.edges[edgeId] ?? { edgeId, traversedCount: 0, active: false };
        next.edges[edgeId] = {
          edgeId,
          traversedCount: prevEdge.traversedCount + 1,
          active: true,
          lastTraversedAt: event.timestamp,
        };
        const record: EdgeTransitionRecord = {
          seq: event.seq,
          timestamp: event.timestamp,
          edgeId,
          fromNodeId: event.payload.fromNodeId,
          toNodeId: event.payload.toNodeId,
          branchKey: event.payload.branchKey ?? event.branchKey,
          label: event.payload.label,
          isRework: event.payload.isRework,
          groupId: event.payload.groupId,
          nodeId: event.nodeId,
          attempt: event.attempt,
        };
        next.edgeTransitions = [...(next.edgeTransitions ?? []), record];
      }
      break;
    }
    case 'human.waiting': {
      if (event.nodeId) {
        const attempt = event.attempt ?? 1;
        const taskId = event.payload.taskId ?? `${event.runId}:${event.nodeId}:${attempt}`;
        const task: HumanTaskDto = {
          taskId,
          runId: event.runId,
          nodeId: event.nodeId,
          nodeLabel: event.payload.nodeLabel ?? event.nodeId,
          attempt,
          status: 'pending',
          prompt: event.payload.prompt ?? '等待人工确认',
          formSchema: event.payload.formSchema ?? [],
          context: event.payload.context ?? {},
          createdAt: event.timestamp,
          seq: event.seq,
        };
        next.humanTasks = { ...(next.humanTasks ?? {}), [taskId]: task };
      }
      break;
    }
    case 'human.resolved': {
      const attempt = event.attempt ?? 1;
      const tasks = { ...(next.humanTasks ?? {}) };
      const targetId =
        event.payload.taskId ??
        (event.nodeId ? `${event.runId}:${event.nodeId}:${attempt}` : undefined);
      const existing =
        (targetId ? tasks[targetId] : undefined) ??
        (event.nodeId
          ? Object.values(tasks).find((t) => t.nodeId === event.nodeId && t.attempt === attempt)
          : undefined);
      if (existing) {
        tasks[existing.taskId] = {
          ...existing,
          status: 'resolved',
          response: event.payload.response,
          resolvedAt: event.timestamp,
        };
        next.humanTasks = tasks;
      } else if (targetId && event.nodeId) {
        tasks[targetId] = {
          taskId: targetId,
          runId: event.runId,
          nodeId: event.nodeId,
          nodeLabel: event.nodeId,
          attempt,
          status: 'resolved',
          prompt: '等待人工确认',
          formSchema: [],
          context: {},
          response: event.payload.response,
          createdAt: event.timestamp,
          resolvedAt: event.timestamp,
          seq: event.seq,
        };
        next.humanTasks = tasks;
      }
      break;
    }
    default:
      break;
  }

  reduceInvocationEvent(next, event);

  // Scoped invocation / group events: mirror safe node-level summaries without
  // interleaving supervisor member text/tool streams.
  const scopedInvocationId =
    'invocationId' in event.payload && typeof event.payload.invocationId === 'string'
      ? event.payload.invocationId
      : event.type === 'invocation.started'
        ? event.payload.invocation.invocationId
        : undefined;

  if (
    scopedInvocationId ||
    event.type.startsWith('invocation.') ||
    event.type.startsWith('group.')
  ) {
    const inv = scopedInvocationId ? next.invocations?.[scopedInvocationId] : undefined;
    if (event.type === 'artifact.created' && event.payload.artifact) {
      const artifact = event.payload.artifact as ArtifactRefDto;
      if (
        !next.artifacts.some((a) => a.artifactId === artifact.artifactId) &&
        inv?.parts.some((p) => p.kind === 'artifact' && p.artifact.artifactId === artifact.artifactId)
      ) {
        next.artifacts.push(artifact);
      }
    }
    if (inv) {
      syncNodeSummaryFromInvocation(next, inv, event);
    }
    return next;
  }

  if (event.nodeId) {
    const baseNode = ensureNode(next, event.nodeId);
    const node = cloneNode(baseNode, event.timestamp);
    const attemptNum = event.attempt ?? (node.currentAttempt || 1);
    const attempt = ensureAttempt(node, attemptNum);
    attempt.firstSeq ??= event.seq;
    attempt.lastSeq = event.seq;

    switch (event.type) {
      case 'node.queued':
        node.status = 'queued';
        node.currentAttempt = attemptNum;
        attempt.status = 'queued';
        break;
      case 'node.started':
        node.status = 'running';
        node.currentAttempt = attemptNum;
        attempt.status = 'running';
        attempt.startedAt = event.timestamp;
        if (event.payload.sessionCode) {
          attempt.sessionCode = event.payload.sessionCode;
        }
        if (event.payload.input) {
          attempt.input = event.payload.input;
        }
        break;
      case 'node.retrying':
        node.status = 'retrying';
        attempt.status = 'retrying';
        break;
      case 'node.output.delta':
        attempt.streamingText += event.payload.delta ?? '';
        break;
      case 'node.tool.started': {
        const payloadRec = event.payload as Record<string, unknown>;
        attempt.toolCalls.push({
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
        });
        break;
      }
      case 'node.tool.completed': {
        const payloadRec = event.payload as Record<string, unknown>;
        const callId = event.payload.callId;
        const target = callId
          ? attempt.toolCalls.find((c) => c.callId === callId)
          : attempt.toolCalls[attempt.toolCalls.length - 1];
        if (target) {
          target.status = event.payload.failed ? 'failed' : 'completed';
          target.finishedAt = event.timestamp;
          if (typeof event.payload.summary === 'string') {
            target.summary = event.payload.summary;
          }
          if (typeof payloadRec.durationMs === 'number') {
            target.durationMs = payloadRec.durationMs;
          }
          if (payloadRec.result !== undefined) {
            target.result = payloadRec.result;
          }
          if (typeof payloadRec.error === 'string') {
            target.error = payloadRec.error;
          }
        }
        break;
      }
      case 'node.completed':
        node.status = 'succeeded';
        attempt.status = 'succeeded';
        attempt.finishedAt = event.timestamp;
        if (typeof event.payload.durationMs === 'number') {
          attempt.durationMs = event.payload.durationMs;
        }
        if (event.payload.output) {
          attempt.output = event.payload.output;
        }
        if (event.payload.usage && typeof event.payload.usage === 'object') {
          const u = event.payload.usage as Record<string, unknown>;
          const prevUsage = next.usage ?? {
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            cachedTokens: 0,
            credits: 0,
            partial: false,
            invocationsWithUsage: 0,
          };
          const num = (v: unknown): number =>
            typeof v === 'number' && Number.isFinite(v) ? v : 0;
          next.usage = {
            inputTokens: prevUsage.inputTokens + num(u.inputTokens),
            outputTokens: prevUsage.outputTokens + num(u.outputTokens),
            totalTokens: prevUsage.totalTokens + num(u.totalTokens),
            cachedTokens: prevUsage.cachedTokens + num(u.cachedTokens),
            credits: prevUsage.credits + num(u.credits),
            partial: prevUsage.partial || Boolean(u.partial),
            invocationsWithUsage: prevUsage.invocationsWithUsage + 1,
          };
        }
        break;
      case 'node.failed':
        node.status = 'failed';
        attempt.status = 'failed';
        attempt.finishedAt = event.timestamp;
        attempt.error = event.payload.error ?? 'Node execution failed';
        break;
      case 'node.skipped':
        node.status = 'skipped';
        attempt.status = 'skipped';
        break;
      case 'human.waiting':
        node.status = 'waiting_human';
        attempt.status = 'waiting_human';
        next.status = 'waiting_human';
        break;
      case 'human.resolved':
        node.status = 'succeeded';
        attempt.status = 'succeeded';
        attempt.finishedAt = event.timestamp;
        if (event.payload.response) {
          attempt.output = event.payload.response;
        }
        next.status = 'running';
        break;
      case 'artifact.created': {
        const art = event.payload.artifact as ArtifactRefDto | undefined;
        if (art) {
          if (!attempt.artifacts.some((a) => a.artifactId === art.artifactId)) {
            attempt.artifacts.push(art);
          }
          if (!next.artifacts.some((a) => a.artifactId === art.artifactId)) {
            next.artifacts.push(art);
          }
        }
        break;
      }
      default:
        break;
    }
    next.nodes[event.nodeId] = node;
  }

  return next;
}

export function reduceExecutionEvents(initial: RunSnapshot, events: ExecutionEvent[]): RunSnapshot {
  return events.reduce(reduceExecutionEvent, initial);
}
