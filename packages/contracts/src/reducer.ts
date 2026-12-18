import { reduceInvocationEvent } from './invocation-reducer.js';
import type {
  ArtifactRefDto,
  ExecutionEvent,
  NodeAttemptDto,
  NodeRuntimeState,
  RunSnapshot,
} from './events.js';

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
    transitions: [],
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
      if (event.payload.output && typeof event.payload.output === 'object') {
        next.output = event.payload.output as Record<string, unknown>;
      }
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      break;
    case 'workflow.failed':
      next.status = 'failed';
      next.finishedAt = event.timestamp;
      next.error =
        typeof event.payload.error === 'string' ? event.payload.error : 'Workflow failed';
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      break;
    case 'workflow.cancelling':
      next.status = 'cancelling';
      break;
    case 'workflow.cancel_failed':
      next.status = 'cancel_failed';
      next.error =
        typeof event.payload.error === 'string' ? event.payload.error : 'Workflow cancel failed';
      break;
    case 'workflow.cancelled':
      next.status = 'cancelled';
      next.finishedAt = event.timestamp;
      for (const [k, edge] of Object.entries(next.edges)) {
        if (edge.active) {
          next.edges[k] = { ...edge, active: false };
        }
      }
      break;
    case 'edge.traversed': {
      const edgeId = typeof event.payload.edgeId === 'string' ? event.payload.edgeId : undefined;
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
      }
      break;
    }
    default:
      break;
  }

  if (
    next.transitions &&
    ['edge.traversed', 'human.waiting', 'human.resolved'].includes(event.type)
  ) {
    next.transitions = [...next.transitions, event];
  }
  reduceInvocationEvent(next, event);
  // Scoped content belongs only to its invocation; the legacy node aggregate
  // must never concatenate text or tool IDs from supervisor members.
  if (
    typeof event.payload.invocationId === 'string' ||
    event.type.startsWith('invocation.') ||
    event.type.startsWith('group.')
  ) {
    if (event.type === 'artifact.created' && event.payload.artifact) {
      const artifact = event.payload.artifact as ArtifactRefDto;
      if (
        !next.artifacts.some((a) => a.artifactId === artifact.artifactId) &&
        next.invocations?.[String(event.payload.invocationId)]?.parts.some(
          (p) => p.kind === 'artifact' && p.artifact.artifactId === artifact.artifactId,
        )
      ) {
        next.artifacts.push(artifact);
      }
    }
    return next;
  }

  if (event.nodeId) {
    const baseNode = ensureNode(next, event.nodeId);
    const node: NodeRuntimeState = {
      ...baseNode,
      attempts: baseNode.attempts.map((a) => ({
        ...a,
        toolCalls: a.toolCalls.map((tool) => ({ ...tool })),
        artifacts: [...a.artifacts],
      })),
      lastUpdatedAt: event.timestamp,
    };
    const attemptNum = event.attempt ?? (node.currentAttempt || 1);
    const attempt = ensureAttempt(node, attemptNum);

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
        if (typeof event.payload.sessionCode === 'string') {
          attempt.sessionCode = event.payload.sessionCode;
        }
        if (event.payload.input && typeof event.payload.input === 'object') {
          attempt.input = event.payload.input as Record<string, unknown>;
        }
        break;
      case 'node.retrying':
        node.status = 'retrying';
        attempt.status = 'retrying';
        break;
      case 'node.output.delta': {
        const delta = typeof event.payload.delta === 'string' ? event.payload.delta : '';
        attempt.streamingText += delta;
        break;
      }
      case 'node.tool.started': {
        const callId =
          typeof event.payload.callId === 'string' ? event.payload.callId : event.eventId;
        const toolName =
          typeof event.payload.toolName === 'string' ? event.payload.toolName : 'tool';
        attempt.toolCalls.push({
          callId,
          toolName,
          status: 'running',
          startedAt: event.timestamp,
        });
        break;
      }
      case 'node.tool.completed': {
        const callId = typeof event.payload.callId === 'string' ? event.payload.callId : undefined;
        const target = callId
          ? attempt.toolCalls.find((c) => c.callId === callId)
          : attempt.toolCalls[attempt.toolCalls.length - 1];
        if (target) {
          target.status = event.payload.failed ? 'failed' : 'completed';
          target.finishedAt = event.timestamp;
          if (typeof event.payload.summary === 'string') {
            target.summary = event.payload.summary;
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
        if (event.payload.output && typeof event.payload.output === 'object') {
          attempt.output = event.payload.output as Record<string, unknown>;
        }
        break;
      case 'node.failed':
        node.status = 'failed';
        attempt.status = 'failed';
        attempt.finishedAt = event.timestamp;
        attempt.error =
          typeof event.payload.error === 'string' ? event.payload.error : 'Node execution failed';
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
        if (event.payload.response && typeof event.payload.response === 'object') {
          attempt.output = event.payload.response as Record<string, unknown>;
        }
        next.status = 'running';
        break;
      case 'artifact.created': {
        const art = event.payload.artifact as ArtifactRefDto | undefined;
        if (art) {
          attempt.artifacts.push(art);
          next.artifacts.push(art);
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
