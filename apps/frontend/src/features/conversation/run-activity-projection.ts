import type {
  ArtifactRefDto,
  ExecutionEvent,
  HumanTaskDto,
  NodeExecutionStatus,
  RunSnapshot,
  InvocationState,
} from '@studio/contracts';
import { createInitialSnapshot, reduceExecutionEvents } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';

export type RunActivityKind =
  'agent' | 'tool' | 'handoff' | 'human' | 'artifact' | 'workflow' | 'group';

export type RunActivityPart =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'activity'; id: string; activity: RunActivity };

export interface RunActivity {
  id: string;
  runId: string;
  kind: RunActivityKind;
  nodeId?: string;
  edgeId?: string;
  sourceNodeId?: string;
  targetNodeId?: string;
  attempt?: number;
  actor: {
    id: string;
    name: string;
    role?: string;
  };
  status: string;
  firstSeq: number;
  lastSeq: number;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  content?: string;
  parts?: RunActivityPart[];
  invocationId?: string;
  groupId?: string;
  ordinal?: number;
  supervisorTurn?: number;
  groupMode?: 'serial' | 'parallel';
  members?: RunActivity[];
  summary?: string;
  output?: Record<string, unknown>;
  error?: string;
  toolName?: string;
  callId?: string;
  edgeLabel?: string;
  isRework?: boolean;
  artifact?: ArtifactRefDto;
  humanTask?: HumanTaskDto;
}

function extractSummary(output: Record<string, unknown> | undefined): string | undefined {
  if (!output) return undefined;
  for (const key of ['summary', 'message', 'feedback', 'conclusion', 'reason', 'text']) {
    const val = output[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return undefined;
}

function getNodeMeta(
  dsl: WorkflowDSL | null | undefined,
  nodeId: string,
): { name: string; role?: string } {
  const node = dsl?.nodes.find((n) => n.id === nodeId);
  if (!node) return { name: nodeId };
  if (node.type === 'agent') {
    return {
      name: node.label,
      role: node.config.agentRef.displayName ?? node.config.agentRef.workbenchAgentId,
    };
  }
  return { name: node.label, role: node.type };
}

/**
 * 领域投影 1：ExecutionEvent[] -> RunActivity[]
 * - 按真实事件 seq 顺序组织，保留并行执行与多轮返工（attempt 1 / 2...）的完整独立轨迹
 * - 刷新恢复与断线重连后从同一事件流确定性还原时间线
 * - 仅在尚无事件序列时降级使用 RunSnapshot
 */
export function projectRunActivities(params: {
  runId: string | null | undefined;
  events: ExecutionEvent[];
  dsl?: WorkflowDSL | null;
  pendingHumanTasks?: HumanTaskDto[];
  snapshot?: RunSnapshot | null;
}): RunActivity[] {
  const { runId, events, dsl, pendingHumanTasks = [], snapshot } = params;
  if (!runId) return [];

  // New runs already have a normalized, incrementally reduced snapshot. Avoid
  // sorting and scanning token history on every incoming delta.
  if (
    snapshot?.runId === runId &&
    snapshot.transitions &&
    Object.keys(snapshot.invocations ?? {}).length > 0
  ) {
    return projectScopedSnapshot(snapshot, dsl, pendingHumanTasks);
  }

  const sortedEvents = Array.from(
    new Map(events.filter((e) => e.runId === runId).map((e) => [e.seq, e])).values(),
  ).sort((a, b) => a.seq - b.seq);

  if (sortedEvents.some((e) => e.type === 'invocation.started' || e.type === 'group.started')) {
    const replay = reduceExecutionEvents(
      createInitialSnapshot(runId, snapshot?.workflowId ?? '', snapshot?.workflowVersionId ?? ''),
      sortedEvents,
    );
    if (replay.invocations) return projectScopedSnapshot(replay, dsl, pendingHumanTasks);
  }

  if (sortedEvents.length === 0 && snapshot) {
    return fallbackFromSnapshot(runId, snapshot, dsl, pendingHumanTasks);
  }

  const activities: RunActivity[] = [];
  const byId = new Map<string, RunActivity>();
  const openText = new Map<string, Extract<RunActivityPart, { kind: 'text' }>>();

  const upsert = (activity: RunActivity): RunActivity => {
    const existing = byId.get(activity.id);
    if (existing) {
      Object.assign(existing, activity);
      return existing;
    }
    byId.set(activity.id, activity);
    activities.push(activity);
    return activity;
  };

  // Preserve the existing flat activity API for focus and legacy consumers; parts
  // reference the same projected activities, never a second execution state.
  const attachPart = (activity: RunActivity) => {
    if (!activity.nodeId) return;
    const ownerId = `${runId}:node:${activity.nodeId}:${activity.attempt ?? 1}`;
    openText.delete(ownerId);
    const owner = byId.get(ownerId);
    if (!owner) return; // Legacy orphan events remain visible at the top level.
    const parts = (owner.parts ??= []);
    if (!parts.some((part) => part.id === activity.id)) {
      parts.push({ kind: 'activity', id: activity.id, activity });
    }
  };

  for (const ev of sortedEvents) {
    const nodeId = ev.nodeId;
    const attempt = ev.attempt ?? 1;

    switch (ev.type) {
      case 'node.started': {
        if (!nodeId) break;
        const meta = getNodeMeta(dsl, nodeId);
        const nodeDef = dsl?.nodes.find((n) => n.id === nodeId);
        if (
          nodeDef &&
          (nodeDef.type === 'start' || nodeDef.type === 'end' || nodeDef.type === 'condition')
        ) {
          break;
        }
        const id = `${runId}:node:${nodeId}:${attempt}`;
        const existing = byId.get(id);
        if (existing) {
          existing.status = 'running';
          existing.lastSeq = ev.seq;
          existing.startedAt = existing.startedAt ?? ev.timestamp;
        } else {
          upsert({
            id,
            runId,
            kind: 'agent',
            nodeId,
            attempt,
            actor: { id: nodeId, name: meta.name, role: meta.role },
            status: 'running',
            firstSeq: ev.seq,
            lastSeq: ev.seq,
            startedAt: ev.timestamp,
            content: '',
          });
        }
        break;
      }

      case 'node.output.delta': {
        if (!nodeId) break;
        const id = `${runId}:node:${nodeId}:${attempt}`;
        const existing = byId.get(id);
        const delta = typeof ev.payload.delta === 'string' ? ev.payload.delta : '';
        if (existing) {
          existing.content = `${existing.content ?? ''}${delta}`;
          existing.lastSeq = ev.seq;
        } else {
          const meta = getNodeMeta(dsl, nodeId);
          upsert({
            id,
            runId,
            kind: 'agent',
            nodeId,
            attempt,
            actor: { id: nodeId, name: meta.name, role: meta.role },
            status: 'running',
            firstSeq: ev.seq,
            lastSeq: ev.seq,
            startedAt: ev.timestamp,
            content: delta,
          });
        }
        const owner = byId.get(id)!;
        if (delta) {
          let part = openText.get(id);
          if (!part) {
            part = { kind: 'text', id: `${id}:text:${ev.seq}`, text: '' };
            (owner.parts ??= []).push(part);
            openText.set(id, part);
          }
          part.text += delta;
        }
        break;
      }

      case 'node.retrying': {
        if (!nodeId) break;
        const id = `${runId}:node:${nodeId}:${attempt}`;
        const existing = byId.get(id);
        openText.delete(id);
        if (existing) {
          existing.status = 'retrying';
          existing.lastSeq = ev.seq;
        }
        break;
      }

      case 'node.completed': {
        if (!nodeId) break;
        const id = `${runId}:node:${nodeId}:${attempt}`;
        const existing = byId.get(id);
        const output =
          ev.payload.output && typeof ev.payload.output === 'object'
            ? (ev.payload.output as Record<string, unknown>)
            : undefined;
        const summary = extractSummary(output);
        const durationMs =
          typeof ev.payload.durationMs === 'number' ? ev.payload.durationMs : undefined;
        openText.delete(id);
        if (existing) {
          existing.status = 'succeeded';
          existing.lastSeq = ev.seq;
          existing.finishedAt = ev.timestamp;
          existing.durationMs = durationMs;
          if (output) existing.output = output;
          if (summary) existing.summary = summary;
        }
        break;
      }

      case 'node.failed': {
        if (!nodeId) break;
        const id = `${runId}:node:${nodeId}:${attempt}`;
        const existing = byId.get(id);
        const errText = typeof ev.payload.error === 'string' ? ev.payload.error : '节点执行失败';
        openText.delete(id);
        if (existing) {
          existing.status = 'failed';
          existing.lastSeq = ev.seq;
          existing.finishedAt = ev.timestamp;
          existing.error = errText;
        }
        break;
      }

      case 'node.tool.started': {
        if (!nodeId) break;
        const callId = typeof ev.payload.callId === 'string' ? ev.payload.callId : ev.eventId;
        const toolName = typeof ev.payload.toolName === 'string' ? ev.payload.toolName : 'tool';
        const meta = getNodeMeta(dsl, nodeId);
        const tool = upsert({
          id: `${runId}:tool:${nodeId}:${attempt}:${callId}`,
          runId,
          kind: 'tool',
          nodeId,
          attempt,
          callId,
          toolName,
          actor: { id: nodeId, name: meta.name, role: meta.role },
          status: 'running',
          firstSeq: ev.seq,
          lastSeq: ev.seq,
          startedAt: ev.timestamp,
        });
        attachPart(tool);
        break;
      }

      case 'node.tool.completed': {
        if (!nodeId) break;
        const callId = typeof ev.payload.callId === 'string' ? ev.payload.callId : undefined;
        const target = callId
          ? byId.get(`${runId}:tool:${nodeId}:${attempt}:${callId}`)
          : [...activities]
              .reverse()
              .find(
                (a) =>
                  a.kind === 'tool' &&
                  a.nodeId === nodeId &&
                  a.attempt === attempt &&
                  a.status === 'running',
              );
        if (target) {
          openText.delete(`${runId}:node:${nodeId}:${attempt}`);
          target.status = ev.payload.failed ? 'failed' : 'completed';
          target.lastSeq = ev.seq;
          target.finishedAt = ev.timestamp;
          if (typeof ev.payload.summary === 'string') {
            target.summary = ev.payload.summary;
          }
        }
        break;
      }

      case 'edge.traversed': {
        const edgeId = typeof ev.payload.edgeId === 'string' ? ev.payload.edgeId : undefined;
        if (!edgeId) break;
        const edgeDef = dsl?.edges.find((e) => e.id === edgeId);
        const sourceId =
          edgeDef?.source ??
          (typeof ev.payload.source === 'string' ? ev.payload.source : undefined);
        const targetId =
          edgeDef?.target ??
          (typeof ev.payload.target === 'string' ? ev.payload.target : undefined);
        const sourceMeta = sourceId ? getNodeMeta(dsl, sourceId) : { name: '上游节点' };
        const targetMeta = targetId ? getNodeMeta(dsl, targetId) : { name: '下游节点' };
        const isRework = Boolean(edgeDef?.isRework ?? ev.payload.isRework);
        const edgeLabel =
          edgeDef?.label ?? (typeof ev.payload.label === 'string' ? ev.payload.label : undefined);

        upsert({
          id: `${runId}:handoff:${edgeId}:${ev.seq}`,
          runId,
          kind: 'handoff',
          edgeId,
          sourceNodeId: sourceId,
          targetNodeId: targetId,
          actor: { id: edgeId, name: `${sourceMeta.name} → ${targetMeta.name}` },
          status: 'completed',
          firstSeq: ev.seq,
          lastSeq: ev.seq,
          startedAt: ev.timestamp,
          edgeLabel,
          isRework,
        });
        break;
      }

      case 'artifact.created': {
        const art = ev.payload.artifact as ArtifactRefDto | undefined;
        if (!art?.artifactId) break;
        const meta = nodeId ? getNodeMeta(dsl, nodeId) : { name: '智能体' };
        const artifactActivity = upsert({
          id: `${runId}:artifact:${art.artifactId}`,
          runId,
          kind: 'artifact',
          nodeId,
          attempt,
          actor: { id: nodeId ?? art.artifactId, name: meta.name },
          status: 'completed',
          firstSeq: ev.seq,
          lastSeq: ev.seq,
          startedAt: ev.timestamp,
          artifact: art,
        });
        attachPart(artifactActivity);
        break;
      }

      case 'human.waiting': {
        if (!nodeId) break;
        const meta = getNodeMeta(dsl, nodeId);
        const task = pendingHumanTasks.find(
          (t) => t.runId === runId && t.nodeId === nodeId && t.attempt === attempt,
        );
        upsert({
          id: `${runId}:human:${nodeId}:${attempt}`,
          runId,
          kind: 'human',
          nodeId,
          attempt,
          actor: { id: nodeId, name: meta.name, role: 'human' },
          status: task?.status ?? 'waiting_human',
          firstSeq: ev.seq,
          lastSeq: ev.seq,
          startedAt: ev.timestamp,
          humanTask: task,
          summary: typeof ev.payload.prompt === 'string' ? ev.payload.prompt : task?.prompt,
        });
        break;
      }

      case 'human.resolved': {
        if (!nodeId) break;
        const existing = byId.get(`${runId}:human:${nodeId}:${attempt}`);
        if (existing) {
          existing.status = 'resolved';
          existing.lastSeq = ev.seq;
          existing.finishedAt = ev.timestamp;
        }
        break;
      }

      default:
        break;
    }
  }

  return activities;
}

function fallbackFromSnapshot(
  runId: string,
  snapshot: RunSnapshot,
  dsl: WorkflowDSL | null | undefined,
  pendingHumanTasks: HumanTaskDto[],
): RunActivity[] {
  const activities: RunActivity[] = [];
  let seq = 1;
  for (const [nodeId, runtime] of Object.entries(snapshot.nodes)) {
    const nodeDef = dsl?.nodes.find((n) => n.id === nodeId);
    if (
      nodeDef &&
      (nodeDef.type === 'start' || nodeDef.type === 'end' || nodeDef.type === 'condition')
    ) {
      continue;
    }
    const meta = getNodeMeta(dsl, nodeId);
    for (const att of runtime.attempts) {
      const status: NodeExecutionStatus = att.status;
      activities.push({
        id: `${runId}:node:${nodeId}:${att.attempt}`,
        runId,
        kind: 'agent',
        nodeId,
        attempt: att.attempt,
        actor: { id: nodeId, name: meta.name, role: meta.role },
        status,
        firstSeq: seq,
        lastSeq: seq,
        startedAt: att.startedAt,
        finishedAt: att.finishedAt,
        durationMs: att.durationMs,
        content: att.streamingText,
        parts: [
          ...(att.streamingText
            ? [
                {
                  kind: 'text' as const,
                  id: `${runId}:legacy:${nodeId}:${att.attempt}:text`,
                  text: att.streamingText,
                },
              ]
            : []),
          ...att.toolCalls.map((tool) => {
            const id = `${runId}:legacy:${nodeId}:${att.attempt}:tool:${tool.callId}`;
            const activity: RunActivity = {
              id,
              runId,
              nodeId,
              attempt: att.attempt,
              kind: 'tool',
              actor: { id: nodeId, name: meta.name },
              status: tool.status,
              firstSeq: seq,
              lastSeq: seq,
              toolName: tool.toolName,
              callId: tool.callId,
              summary: tool.summary,
            };
            return { kind: 'activity' as const, id, activity };
          }),
          ...att.artifacts.map((artifact) => {
            const id = `${runId}:artifact:${artifact.artifactId}`;
            const activity: RunActivity = {
              id,
              runId,
              nodeId,
              attempt: att.attempt,
              kind: 'artifact',
              actor: { id: nodeId, name: meta.name },
              status: 'completed',
              firstSeq: seq,
              lastSeq: seq,
              artifact,
            };
            return { kind: 'activity' as const, id, activity };
          }),
        ],
        summary: extractSummary(att.output),
        output: att.output,
        error: att.error,
      });
      seq += 1;
    }
  }

  for (const task of pendingHumanTasks.filter((t) => t.runId === runId && t.status === 'pending')) {
    activities.push({
      id: `${runId}:human:${task.nodeId}:${task.attempt}`,
      runId,
      kind: 'human',
      nodeId: task.nodeId,
      attempt: task.attempt,
      actor: { id: task.nodeId, name: task.nodeLabel, role: 'human' },
      status: task.status,
      firstSeq: seq,
      lastSeq: seq,
      startedAt: task.createdAt,
      humanTask: task,
      summary: task.prompt,
    });
    seq += 1;
  }

  return activities;
}

const invocationCache = new WeakMap<InvocationState, RunActivity>();
function projectInvocation(runId: string, inv: InvocationState): RunActivity {
  const cached = invocationCache.get(inv);
  if (cached) return cached;
  const actor = { id: inv.agentId, name: inv.name, role: inv.role };
  const base = {
    runId,
    nodeId: inv.nodeId,
    attempt: inv.attempt,
    invocationId: inv.invocationId,
    groupId: inv.groupId,
    ordinal: inv.ordinal,
    supervisorTurn: inv.supervisorTurn,
    actor,
    firstSeq: inv.firstSeq,
    lastSeq: inv.firstSeq,
  };
  const parts: RunActivityPart[] = inv.parts.map((part) => {
    if (part.kind === 'text') return part;
    const activity: RunActivity =
      part.kind === 'tool'
        ? {
            ...base,
            id: part.id,
            kind: 'tool',
            toolName: part.tool.toolName,
            callId: part.tool.callId,
            status: part.tool.status,
            summary: part.tool.summary,
            startedAt: part.tool.startedAt,
            finishedAt: part.tool.finishedAt,
          }
        : { ...base, id: part.id, kind: 'artifact', status: 'completed', artifact: part.artifact };
    return { kind: 'activity', id: part.id, activity };
  });
  const activity: RunActivity = {
    ...base,
    id: inv.invocationId,
    kind: 'agent',
    status: inv.status,
    startedAt: inv.startedAt,
    finishedAt: inv.finishedAt,
    durationMs: inv.durationMs,
    parts,
    content: inv.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join(''),
    summary: extractSummary(inv.output),
    output: inv.output,
    error: inv.error,
  };
  invocationCache.set(inv, activity);
  return activity;
}

function projectScopedSnapshot(
  snapshot: RunSnapshot,
  dsl: WorkflowDSL | null | undefined,
  pendingHumanTasks: HumanTaskDto[],
): RunActivity[] {
  const { runId } = snapshot;
  const activities = projectRunActivities({
    runId,
    events: snapshot.transitions ?? [],
    dsl,
    pendingHumanTasks,
  });
  const invocations = Object.values(snapshot.invocations ?? {});
  const byId = new Map(invocations.map((inv) => [inv.invocationId, projectInvocation(runId, inv)]));
  // Legacy occurrences may coexist with new ones after an upgrade; never
  // synthesize an invocation for legacy text from a shared supervisor node.
  for (const inv of invocations) if (!inv.groupId) activities.push(byId.get(inv.invocationId)!);
  for (const group of Object.values(snapshot.groups ?? {})) {
    const members = group.members.flatMap((member) => {
      const activity = byId.get(member.invocationId);
      return activity ? [activity] : [];
    });
    activities.push({
      id: group.groupId,
      runId,
      kind: 'group',
      actor: { id: group.groupId, name: group.mode === 'parallel' ? '并行协作' : '任务委派' },
      groupMode: group.mode,
      status: group.status,
      firstSeq: group.firstSeq,
      lastSeq: group.firstSeq,
      error: group.error,
      members,
    });
  }
  return activities.sort((a, b) => a.firstSeq - b.firstSeq);
}
