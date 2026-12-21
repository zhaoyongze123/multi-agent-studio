import {
  createInitialSnapshot,
  reduceExecutionEvents,
  upcastRunSnapshot,
  type ArtifactRefDto,
  type ExecutionEvent,
  type HumanTaskDto,
  type InvocationState,
  type NodeAttemptDto,
  type NodeExecutionStatus,
  type NodeToolCallDto,
  type RunSnapshot,
  type WorkflowRunStatus,
} from '@studio/contracts';
import type { WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';
import { selectRunHumanTasks } from '../../hooks/useRunStream.ts';
import type { CanvasMode, ExecutionFocus } from '../../stores/runtime-store.ts';

export interface CanvasNodeRuntimeVM {
  mode: CanvasMode;
  status: NodeExecutionStatus;
  attemptCount: number;
  latestDurationMs?: number;
  matchedBranchLabel: string | null;
  isFocused: boolean;
  hasOtherFocus: boolean;
}

export interface CanvasEdgeRuntimeVM {
  mode: CanvasMode;
  traversedCount: number;
  isTraversed: boolean;
  isActive: boolean;
  isFocused: boolean;
}

/**
 * Pure ViewModel selector for a canvas node: derives visual runtime status,
 * matched condition branch label, and focus state without any store coupling.
 */
export function selectCanvasNodeVM(params: {
  dslNode: WorkflowNode;
  snapshot: RunSnapshot | null | undefined;
  mode: CanvasMode;
  focus: ExecutionFocus | null;
}): CanvasNodeRuntimeVM {
  const { dslNode, snapshot, mode, focus } = params;
  const runtime = mode === 'design' ? undefined : snapshot?.nodes[dslNode.id];
  const snapshotRunId = snapshot?.runId ?? null;

  const isFocused = Boolean(
    mode !== 'design' &&
      focus &&
      snapshotRunId &&
      focus.runId === snapshotRunId &&
      ((focus.target.kind === 'node' && focus.target.id === dslNode.id) ||
        (focus.target.kind === 'activity' && focus.target.nodeId === dslNode.id)),
  );
  const hasOtherFocus = Boolean(
    mode !== 'design' && focus && snapshotRunId && focus.runId === snapshotRunId && !isFocused,
  );

  const status: NodeExecutionStatus =
    mode === 'design' ? 'pending' : (runtime?.status ?? 'pending');
  const latestAttempt = runtime?.attempts[runtime.attempts.length - 1];
  const attemptCount = runtime?.attempts.length ?? 0;

  const matchedBranch =
    dslNode.type === 'condition' && mode !== 'design'
      ? latestAttempt?.output?.matchedBranch
      : undefined;
  const matchedBranchLabel =
    typeof matchedBranch === 'string'
      ? ((dslNode.type === 'condition'
          ? dslNode.config.branches.find((b) => b.id === matchedBranch)?.label
          : undefined) ?? matchedBranch)
      : null;

  return {
    mode,
    status,
    attemptCount,
    latestDurationMs: latestAttempt?.durationMs,
    matchedBranchLabel,
    isFocused,
    hasOtherFocus,
  };
}

/**
 * Pure ViewModel selector for a canvas edge.
 */
export function selectCanvasEdgeVM(params: {
  edgeId: string;
  snapshot: RunSnapshot | null | undefined;
  mode: CanvasMode;
  focus: ExecutionFocus | null;
}): CanvasEdgeRuntimeVM {
  const { edgeId, snapshot, mode, focus } = params;
  const edgeState = mode === 'design' ? undefined : snapshot?.edges[edgeId];
  const snapshotRunId = snapshot?.runId ?? null;

  const traversedCount = edgeState?.traversedCount ?? 0;
  const isTraversed = mode !== 'design' && traversedCount > 0;
  const isActive = mode === 'live' && Boolean(edgeState?.active);
  const isFocused = Boolean(
    mode !== 'design' &&
      focus &&
      snapshotRunId &&
      focus.runId === snapshotRunId &&
      focus.target.kind === 'edge' &&
      focus.target.id === edgeId,
  );

  return {
    mode,
    traversedCount,
    isTraversed,
    isActive,
    isFocused,
  };
}

export interface InspectorAttemptVM {
  key: string;
  attempt: number;
  status: NodeExecutionStatus;
  name?: string;
  invocationId?: string;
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

export interface NodeInspectorVM {
  node: WorkflowNode;
  title: string;
  status?: NodeExecutionStatus;
  attempts: InspectorAttemptVM[];
  allArtifacts: ArtifactRefDto[];
  activeHumanTask?: HumanTaskDto;
}

function invocationToAttemptVM(inv: InvocationState, fallbackInput?: Record<string, unknown>): InspectorAttemptVM {
  return {
    key: inv.invocationId,
    attempt: inv.attempt,
    status: inv.status,
    name: inv.name,
    invocationId: inv.invocationId,
    startedAt: inv.startedAt,
    finishedAt: inv.finishedAt,
    durationMs: inv.durationMs,
    sessionCode: inv.contextId,
    input: inv.input ?? fallbackInput,
    output: inv.output,
    streamingText: inv.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join(''),
    toolCalls: inv.parts.flatMap((p) => (p.kind === 'tool' ? [p.tool] : [])),
    artifacts: inv.parts.flatMap((p) => (p.kind === 'artifact' ? [p.artifact] : [])),
    error: inv.error,
  };
}

function legacyAttemptToVM(att: NodeAttemptDto): InspectorAttemptVM {
  return {
    key: `attempt-${att.attempt}`,
    attempt: att.attempt,
    status: att.status,
    startedAt: att.startedAt,
    finishedAt: att.finishedAt,
    durationMs: att.durationMs,
    sessionCode: att.sessionCode,
    input: att.input,
    output: att.output,
    streamingText: att.streamingText,
    toolCalls: att.toolCalls,
    artifacts: att.artifacts,
    error: att.error,
  };
}

/**
 * Pure ViewModel selector for ExecutionInspector: unifies scoped invocations,
 * legacy attempts, bounded inputs, artifacts, and materialized human tasks.
 */
export function selectInspectorVM(params: {
  dsl: WorkflowDSL;
  snapshot: RunSnapshot | null | undefined;
  runId?: string | null;
  nodeId: string | null | undefined;
  attempt?: number;
  invocationId?: string;
  pendingHumanTasks?: HumanTaskDto[];
}): NodeInspectorVM | null {
  const { dsl, snapshot, runId, nodeId, attempt, invocationId, pendingHumanTasks } = params;
  if (!nodeId) return null;
  const node = dsl.nodes.find((n) => n.id === nodeId);
  if (!node) return null;

  const normalizedSnap = snapshot ? upcastRunSnapshot(snapshot) : null;
  const nodeRuntime = normalizedSnap?.nodes[nodeId];
  const effectiveRunId = runId ?? normalizedSnap?.runId;

  const allTasks = selectRunHumanTasks(normalizedSnap, pendingHumanTasks);
  const activeHumanTask = effectiveRunId
    ? allTasks.find(
        (t) => t.runId === effectiveRunId && t.nodeId === node.id && t.status === 'pending',
      )
    : undefined;

  const scopedInvocations = Object.values(normalizedSnap?.invocations ?? {})
    .filter(
      (inv) =>
        inv.nodeId === nodeId &&
        (!invocationId || inv.invocationId === invocationId) &&
        (!attempt || inv.attempt === attempt),
    )
    .sort((a, b) => a.firstSeq - b.firstSeq);

  const focusedInvocation = invocationId ? scopedInvocations[0] : undefined;
  const attempts: InspectorAttemptVM[] = scopedInvocations.length
    ? scopedInvocations.map((inv) => {
        const nodeAttempt = nodeRuntime?.attempts.find((a) => a.attempt === inv.attempt);
        return invocationToAttemptVM(inv, nodeAttempt?.input);
      })
    : invocationId
      ? []
      : (nodeRuntime?.attempts ?? [])
          .filter((a) => !attempt || a.attempt === attempt)
          .map(legacyAttemptToVM);

  return {
    node,
    title: focusedInvocation?.name ?? node.label,
    status: focusedInvocation?.status ?? nodeRuntime?.status,
    attempts,
    allArtifacts: attempts.flatMap((a) => a.artifacts),
    activeHumanTask,
  };
}

export interface TraceMemberVM {
  invocationId: string;
  nodeId: string;
  attempt: number;
  name: string;
  role: InvocationState['role'];
  status: NodeExecutionStatus;
  durationMs?: number;
  artifactCount: number;
  isSelected: boolean;
}

export interface TraceGroupVM {
  groupId: string;
  mode: 'serial' | 'parallel';
  status: 'running' | 'succeeded' | 'failed' | 'cancelled';
  members: TraceMemberVM[];
}

export interface TraceAttemptVM {
  attempt: number;
  status: NodeExecutionStatus;
  durationMs?: number;
  artifactCount: number;
  groups: TraceGroupVM[];
  standaloneInvocations: TraceMemberVM[];
}

export interface TraceNodeVM {
  nodeId: string;
  label: string;
  nodeType: WorkflowNode['type'];
  status: NodeExecutionStatus;
  isSelected: boolean;
  attempts: TraceAttemptVM[];
}

/**
 * Pure ViewModel selector for ExecutionTraceTree: renders DSL nodes, attempts,
 * AND v2 collaboration groups / member invocations cleanly in one tree.
 */
export function selectTraceTreeVM(params: {
  dsl: WorkflowDSL;
  snapshot: RunSnapshot | null | undefined;
  focus: ExecutionFocus | null;
}): TraceNodeVM[] {
  const { dsl, snapshot, focus } = params;
  const normalizedSnap = snapshot ? upcastRunSnapshot(snapshot) : null;
  const invocations = Object.values(normalizedSnap?.invocations ?? {});
  const groups = Object.values(normalizedSnap?.groups ?? {});

  const focusedNodeId =
    focus?.target.kind === 'node'
      ? focus.target.id
      : focus?.target.kind === 'activity'
        ? focus.target.nodeId
        : undefined;
  const focusedInvocationId =
    focus?.target.kind === 'node'
      ? focus.target.invocationId
      : focus?.target.kind === 'activity'
        ? focus.target.id
        : undefined;

  return dsl.nodes.map((node) => {
    const rt = normalizedSnap?.nodes[node.id];
    const nodeInvocations = invocations
      .filter((inv) => inv.nodeId === node.id)
      .sort((a, b) => a.firstSeq - b.firstSeq);

    const attemptNums = new Set<number>([
      ...(rt?.attempts.map((a) => a.attempt) ?? []),
      ...nodeInvocations.map((inv) => inv.attempt),
    ]);

    const attempts: TraceAttemptVM[] = Array.from(attemptNums)
      .sort((a, b) => a - b)
      .map((attemptNum) => {
        const legacyAtt = rt?.attempts.find((a) => a.attempt === attemptNum);
        const attInvocations = nodeInvocations.filter((inv) => inv.attempt === attemptNum);
        const groupedIds = new Set<string>();

        const attGroups: TraceGroupVM[] = groups
          .filter((g) => g.members.some((m) => m.nodeId === node.id && m.attempt === attemptNum))
          .sort((a, b) => a.firstSeq - b.firstSeq)
          .map((g) => {
            const members: TraceMemberVM[] = g.members.flatMap((m) => {
              const inv = normalizedSnap?.invocations?.[m.invocationId];
              if (!inv) return [];
              groupedIds.add(inv.invocationId);
              return [
                {
                  invocationId: inv.invocationId,
                  nodeId: inv.nodeId,
                  attempt: inv.attempt,
                  name: inv.name,
                  role: inv.role,
                  status: inv.status,
                  durationMs: inv.durationMs,
                  artifactCount: inv.parts.filter((p) => p.kind === 'artifact').length,
                  isSelected: focusedInvocationId === inv.invocationId,
                },
              ];
            });
            return {
              groupId: g.groupId,
              mode: g.mode,
              status: g.status,
              members,
            };
          });

        const standaloneInvocations: TraceMemberVM[] = attInvocations
          .filter((inv) => !groupedIds.has(inv.invocationId) && inv.role !== 'agent')
          .map((inv) => ({
            invocationId: inv.invocationId,
            nodeId: inv.nodeId,
            attempt: inv.attempt,
            name: inv.name,
            role: inv.role,
            status: inv.status,
            durationMs: inv.durationMs,
            artifactCount: inv.parts.filter((p) => p.kind === 'artifact').length,
            isSelected: focusedInvocationId === inv.invocationId,
          }));

        const invArtifactCount = attInvocations.reduce(
          (sum, inv) => sum + inv.parts.filter((p) => p.kind === 'artifact').length,
          0,
        );

        return {
          attempt: attemptNum,
          status: legacyAtt?.status ?? attInvocations.at(-1)?.status ?? 'pending',
          durationMs: legacyAtt?.durationMs ?? attInvocations.at(-1)?.durationMs,
          artifactCount: Math.max(legacyAtt?.artifacts.length ?? 0, invArtifactCount),
          groups: attGroups,
          standaloneInvocations,
        };
      });

    return {
      nodeId: node.id,
      label: node.label,
      nodeType: node.type,
      status: rt?.status ?? 'pending',
      isSelected: focusedNodeId === node.id && !focusedInvocationId,
      attempts,
    };
  });
}

export interface RunMetricsVM {
  status: WorkflowRunStatus;
  appliedSeq: number;
  artifactCount: number;
  reworkCount: number;
}

/**
 * Shared run summary metrics for LiveExecutionPage and ReplayPage.
 */
export function selectRunMetrics(
  dsl: WorkflowDSL | null | undefined,
  snapshot: RunSnapshot | null | undefined,
): RunMetricsVM {
  const reworkCount = (dsl?.edges ?? [])
    .filter((e) => e.isRework)
    .reduce((sum, edge) => sum + (snapshot?.edges[edge.id]?.traversedCount ?? 0), 0);

  return {
    status: snapshot?.status ?? 'pending',
    appliedSeq: snapshot?.appliedSeq ?? 0,
    artifactCount: snapshot?.artifacts.length ?? 0,
    reworkCount,
  };
}

const REPLAY_KEYFRAME_STRIDE = 50;
const replayKeyframeCache = new WeakMap<ExecutionEvent[], Map<number, RunSnapshot>>();

/**
 * Keyframe-cached pure selector for ReplayPage slider scrubbing:
 * caches intermediate snapshots every 50 events keyed by events array reference,
 * so scrubbing only reduces at most 49 events instead of replaying from seq=0.
 */
export function selectReplaySnapshot(params: {
  runId: string;
  workflowId: string;
  workflowVersionId: string;
  events: ExecutionEvent[];
  cursor: number;
}): RunSnapshot {
  const { runId, workflowId, workflowVersionId, events, cursor } = params;
  const clamped = Math.max(0, Math.min(cursor, events.length));
  if (clamped === 0) {
    return createInitialSnapshot(runId, workflowId, workflowVersionId);
  }

  let cache = replayKeyframeCache.get(events);
  if (!cache) {
    cache = new Map<number, RunSnapshot>();
    replayKeyframeCache.set(events, cache);
  }

  // Find highest cached keyframe <= clamped
  const targetBucket = Math.floor(clamped / REPLAY_KEYFRAME_STRIDE) * REPLAY_KEYFRAME_STRIDE;
  let baseCursor = 0;
  let baseSnap = createInitialSnapshot(runId, workflowId, workflowVersionId);

  for (let b = targetBucket; b > 0; b -= REPLAY_KEYFRAME_STRIDE) {
    const cached = cache.get(b);
    if (cached) {
      baseCursor = b;
      baseSnap = cached;
      break;
    }
  }

  // Populate intermediate keyframes up to targetBucket
  let currentCursor = baseCursor;
  let currentSnap = baseSnap;
  while (currentCursor + REPLAY_KEYFRAME_STRIDE <= targetBucket) {
    const nextCursor = currentCursor + REPLAY_KEYFRAME_STRIDE;
    currentSnap = reduceExecutionEvents(currentSnap, events.slice(currentCursor, nextCursor));
    cache.set(nextCursor, currentSnap);
    currentCursor = nextCursor;
  }

  if (currentCursor === clamped) {
    return currentSnap;
  }

  return reduceExecutionEvents(currentSnap, events.slice(currentCursor, clamped));
}
