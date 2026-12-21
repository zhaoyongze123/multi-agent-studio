import type {
  ArtifactRefDto,
  EdgeTransitionRecord,
  ExecutionEvent,
  HumanTaskDto,
  InvocationState,
  NodeExecutionStatus,
  RunSnapshot,
} from '@studio/contracts';
import { createInitialSnapshot, reduceExecutionEvents, upcastRunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { selectRunHumanTasks } from '../../hooks/useRunStream.ts';
import type { ExecutionFocus } from '../../stores/runtime-store.ts';

export interface RunActivityActor {
  id: string;
  name: string;
  role?: string;
}

interface BaseRunActivity {
  id: string;
  runId: string;
  actor: RunActivityActor;
  status: string;
  firstSeq: number;
  lastSeq: number;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
}

export interface ToolRunActivity extends BaseRunActivity {
  kind: 'tool';
  nodeId?: string;
  attempt?: number;
  invocationId?: string;
  toolName: string;
  callId: string;
  summary?: string;
  connectorId?: string;
  args?: Record<string, unknown>;
  result?: unknown;
  error?: string;
}

export interface ArtifactRunActivity extends BaseRunActivity {
  kind: 'artifact';
  nodeId?: string;
  attempt?: number;
  invocationId?: string;
  artifact: ArtifactRefDto;
}

export type RunActivityPart =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'activity'; id: string; activity: ToolRunActivity | ArtifactRunActivity };

export interface AgentRunActivity extends BaseRunActivity {
  kind: 'agent';
  nodeId?: string;
  attempt?: number;
  invocationId?: string;
  groupId?: string;
  ordinal?: number;
  supervisorTurn?: number;
  content?: string;
  parts?: RunActivityPart[];
  summary?: string;
  output?: Record<string, unknown>;
  error?: string;
}

export interface GroupRunActivity extends BaseRunActivity {
  kind: 'group';
  groupMode: 'serial' | 'parallel';
  members: AgentRunActivity[];
  error?: string;
}

export interface HandoffRunActivity extends BaseRunActivity {
  kind: 'handoff';
  edgeId: string;
  sourceNodeId?: string;
  targetNodeId?: string;
  edgeLabel?: string;
  isRework?: boolean;
}

export interface HumanRunActivity extends BaseRunActivity {
  kind: 'human';
  nodeId: string;
  attempt: number;
  humanTask?: HumanTaskDto;
  summary?: string;
}

export type RunActivity =
  | AgentRunActivity
  | GroupRunActivity
  | HandoffRunActivity
  | HumanRunActivity
  | ToolRunActivity
  | ArtifactRunActivity;

export type RunActivityKind = RunActivity['kind'];

export interface TimelineSummaryVM {
  stages: RunActivity[];
  uniqueAgentCount: number;
  roundCount: number;
  reworkCount: number;
  countLabel: string;
  hasPendingHuman: boolean;
  focusedActivityId: string | null;
}

/**
 * Pure ViewModel helper for RunActivityTimeline header counts, pending human check,
 * and single resolved focusedActivityId.
 */
export function selectTimelineSummary(
  activities: RunActivity[],
  focus: ExecutionFocus | null,
  runId: string,
): TimelineSummaryVM {
  const stages: RunActivity[] = activities.flatMap((a) => (a.kind === 'group' ? a.members : [a]));
  const agentSteps = stages.filter((a): a is AgentRunActivity => a.kind === 'agent');
  const uniqueAgentCount = new Set(
    agentSteps.map((a) => (a.actor.role === 'member' ? a.actor.id : (a.nodeId ?? a.id))),
  ).size;
  const maxAttempt = agentSteps.reduce((max, a) => Math.max(max, a.attempt ?? 1), 1);
  const reworkCount = stages.filter((a) => a.kind === 'handoff' && Boolean(a.isRework)).length;
  const roundCount = Math.max(maxAttempt, reworkCount > 0 ? reworkCount + 1 : 1);

  const summarySegments: string[] = [];
  if (uniqueAgentCount > 0) {
    summarySegments.push(`${uniqueAgentCount} 个 Agent`);
    if (roundCount > 1) summarySegments.push(`${roundCount} 轮执行`);
    if (reworkCount > 0) summarySegments.push(`${reworkCount} 次返工`);
  } else {
    summarySegments.push(`${activities.length} 项协作活动`);
  }
  const countLabel = summarySegments.join(' · ');

  const hasPendingHuman = activities.some(
    (a) => a.kind === 'human' && a.humanTask?.status === 'pending',
  );

  let focusedActivityId: string | null = null;
  if (focus && focus.runId === runId) {
    const match = [...stages].reverse().find((act) => {
      if (focus.target.kind === 'activity') return act.id === focus.target.id;
      if (focus.target.kind === 'node') {
        if (act.kind !== 'agent' || act.nodeId !== focus.target.id) return false;
        if (focus.target.invocationId) return act.invocationId === focus.target.invocationId;
        return focus.target.attempt ? act.attempt === focus.target.attempt : true;
      }
      if (focus.target.kind === 'edge') {
        return act.kind === 'handoff' && act.edgeId === focus.target.id;
      }
      return false;
    });
    focusedActivityId = match?.id ?? null;
  }

  return {
    stages,
    uniqueAgentCount,
    roundCount,
    reworkCount,
    countLabel,
    hasPendingHuman,
    focusedActivityId,
  };
}

export interface TimelineRoundGroup {
  round: number;
  label: string;
  reworkTrigger?: HandoffRunActivity;
  activities: RunActivity[];
}

/**
 * Pure selector grouping collaboration activities into chronological execution rounds.
 * - Round 1 starts with initial activities ("第 1 轮 · 初始执行").
 * - Each rework handoff (or jump in agent attempt number) begins a new round ("第 2 轮 · 整改复核").
 */
export function selectTimelineRounds(activities: RunActivity[]): TimelineRoundGroup[] {
  if (activities.length === 0) return [];

  const rounds: TimelineRoundGroup[] = [];
  let currentRoundNum = 1;
  let currentGroup: TimelineRoundGroup = {
    round: 1,
    label: '第 1 轮 · 初始执行',
    activities: [],
  };

  const formatRoundLabel = (round: number) => {
    if (round === 1) return '第 1 轮 · 初始执行';
    if (round === 2) return '第 2 轮 · 整改复核';
    return `第 ${round} 轮 · 复核执行`;
  };

  const pushCurrentIfNonEmpty = () => {
    if (currentGroup.activities.length > 0 || currentGroup.reworkTrigger) {
      rounds.push(currentGroup);
    }
  };

  for (const act of activities) {
    if (act.kind === 'handoff' && act.isRework) {
      pushCurrentIfNonEmpty();
      currentRoundNum += 1;
      currentGroup = {
        round: currentRoundNum,
        label: formatRoundLabel(currentRoundNum),
        reworkTrigger: act,
        activities: [],
      };
      continue;
    }

    if (
      act.kind === 'agent' &&
      typeof act.attempt === 'number' &&
      act.attempt > currentRoundNum &&
      currentGroup.activities.length > 0
    ) {
      pushCurrentIfNonEmpty();
      currentRoundNum = act.attempt;
      currentGroup = {
        round: currentRoundNum,
        label: formatRoundLabel(currentRoundNum),
        activities: [act],
      };
      continue;
    }

    currentGroup.activities.push(act);
  }

  pushCurrentIfNonEmpty();
  return rounds;
}

/**
 * 过滤普通顺序连线（Agent A → Agent B），仅保留条件分支命中或返工路由。
 */
export function isMeaningfulHandoff(act: HandoffRunActivity): boolean {
  return Boolean(act.isRework || act.edgeLabel?.trim());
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

function projectEdgeTransition(
  runId: string,
  tr: EdgeTransitionRecord,
  dsl: WorkflowDSL | null | undefined,
): HandoffRunActivity {
  const edgeDef = dsl?.edges.find((e) => e.id === tr.edgeId);
  const sourceId = edgeDef?.source ?? tr.fromNodeId;
  const targetId = edgeDef?.target ?? tr.toNodeId;
  const sourceMeta = sourceId ? getNodeMeta(dsl, sourceId) : { name: '上游节点' };
  const targetMeta = targetId ? getNodeMeta(dsl, targetId) : { name: '下游节点' };
  return {
    id: `${runId}:handoff:${tr.edgeId}:${tr.seq}`,
    runId,
    kind: 'handoff',
    edgeId: tr.edgeId,
    sourceNodeId: sourceId,
    targetNodeId: targetId,
    actor: { id: tr.edgeId, name: `${sourceMeta.name} → ${targetMeta.name}` },
    status: 'completed',
    firstSeq: tr.seq,
    lastSeq: tr.seq,
    startedAt: tr.timestamp,
    edgeLabel: edgeDef?.label ?? tr.label,
    isRework: Boolean(edgeDef?.isRework ?? tr.isRework),
  };
}

function projectHumanTaskActivity(
  runId: string,
  task: HumanTaskDto,
  dsl: WorkflowDSL | null | undefined,
  fallbackSeq: number,
): HumanRunActivity {
  const meta = getNodeMeta(dsl, task.nodeId);
  const seq = task.seq ?? fallbackSeq;
  return {
    id: `${runId}:human:${task.nodeId}:${task.attempt}`,
    runId,
    kind: 'human',
    nodeId: task.nodeId,
    attempt: task.attempt,
    actor: { id: task.nodeId, name: meta.name || task.nodeLabel, role: 'human' },
    status: task.status === 'pending' ? 'waiting_human' : task.status,
    firstSeq: seq,
    lastSeq: seq,
    startedAt: task.createdAt,
    finishedAt: task.resolvedAt,
    humanTask: task,
    summary: task.prompt,
  };
}

/**
 * 领域投影：RunSnapshot / ExecutionEvent[] -> 强类型树形 RunActivity[]
 * - 优先消费增量归约后的规范化快照（invocations / groups / edgeTransitions / humanTasks）
 * - 归属于智能体节点的工具调用与产物直接挂载在 agent.parts 内，不再顶层重复输出
 */
export function projectRunActivities(params: {
  runId: string | null | undefined;
  events?: ExecutionEvent[];
  dsl?: WorkflowDSL | null;
  pendingHumanTasks?: HumanTaskDto[];
  snapshot?: RunSnapshot | null;
}): RunActivity[] {
  const { runId, events = [], dsl, pendingHumanTasks = [], snapshot } = params;
  if (!runId) return [];

  const normalizedSnap = snapshot?.runId === runId ? upcastRunSnapshot(snapshot) : null;

  // Fast path: normalized v2 snapshot with invocations already present
  if (normalizedSnap && Object.keys(normalizedSnap.invocations ?? {}).length > 0) {
    return projectScopedSnapshot(normalizedSnap, dsl, pendingHumanTasks);
  }

  const sortedEvents = Array.from(
    new Map(events.filter((e) => e.runId === runId).map((e) => [e.seq, e])).values(),
  ).sort((a, b) => a.seq - b.seq);

  if (sortedEvents.some((e) => e.type === 'invocation.started' || e.type === 'group.started')) {
    const replay = reduceExecutionEvents(
      createInitialSnapshot(
        runId,
        normalizedSnap?.workflowId ?? '',
        normalizedSnap?.workflowVersionId ?? '',
      ),
      sortedEvents,
    );
    if (replay.invocations) {
      return projectScopedSnapshot(replay, dsl, pendingHumanTasks);
    }
  }

  if (sortedEvents.length === 0 && normalizedSnap) {
    return fallbackFromSnapshot(runId, normalizedSnap, dsl, pendingHumanTasks);
  }

  return projectLegacyEvents(runId, sortedEvents, dsl, pendingHumanTasks);
}

function projectLegacyEvents(
  runId: string,
  sortedEvents: ExecutionEvent[],
  dsl: WorkflowDSL | null | undefined,
  pendingHumanTasks: HumanTaskDto[],
): RunActivity[] {
  const activities: RunActivity[] = [];
  const byId = new Map<string, RunActivity>();
  const openText = new Map<string, Extract<RunActivityPart, { kind: 'text' }>>();

  const upsert = <T extends RunActivity>(activity: T, addTopLevel = true): T => {
    const existing = byId.get(activity.id);
    if (existing) {
      Object.assign(existing, activity);
      return existing as T;
    }
    byId.set(activity.id, activity);
    if (addTopLevel) {
      activities.push(activity);
    }
    return activity;
  };

  // Attach tool/artifact directly under its owning agent part (tree output, no top-level duplication).
  // Orphan events whose owner agent never appeared remain visible at the top level.
  const attachPartOrTopLevel = (activity: ToolRunActivity | ArtifactRunActivity) => {
    if (activity.nodeId) {
      const ownerId = `${runId}:node:${activity.nodeId}:${activity.attempt ?? 1}`;
      openText.delete(ownerId);
      const owner = byId.get(ownerId);
      if (owner && owner.kind === 'agent') {
        byId.set(activity.id, activity);
        const parts = (owner.parts ??= []);
        if (!parts.some((part) => part.id === activity.id)) {
          parts.push({ kind: 'activity', id: activity.id, activity });
        }
        return;
      }
    }
    upsert(activity, true);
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
        if (existing && existing.kind === 'agent') {
          existing.status = 'running';
          existing.lastSeq = ev.seq;
          existing.startedAt = existing.startedAt ?? ev.timestamp;
        } else {
          upsert<AgentRunActivity>({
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
        const delta = ev.payload.delta ?? '';
        let owner: AgentRunActivity;
        if (existing && existing.kind === 'agent') {
          existing.content = `${existing.content ?? ''}${delta}`;
          existing.lastSeq = ev.seq;
          owner = existing;
        } else {
          const meta = getNodeMeta(dsl, nodeId);
          owner = upsert<AgentRunActivity>({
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
        const output = ev.payload.output;
        const summary = extractSummary(output);
        openText.delete(id);
        if (existing && existing.kind === 'agent') {
          existing.status = 'succeeded';
          existing.lastSeq = ev.seq;
          existing.finishedAt = ev.timestamp;
          existing.durationMs = ev.payload.durationMs;
          if (output) existing.output = output;
          if (summary) existing.summary = summary;
        }
        break;
      }

      case 'node.failed': {
        if (!nodeId) break;
        const id = `${runId}:node:${nodeId}:${attempt}`;
        const existing = byId.get(id);
        openText.delete(id);
        if (existing && existing.kind === 'agent') {
          existing.status = 'failed';
          existing.lastSeq = ev.seq;
          existing.finishedAt = ev.timestamp;
          existing.error = ev.payload.error ?? '节点执行失败';
        }
        break;
      }

      case 'node.tool.started': {
        if (!nodeId) break;
        const callId = ev.payload.callId ?? ev.eventId;
        const toolName = ev.payload.toolName ?? 'tool';
        const meta = getNodeMeta(dsl, nodeId);
        const tool: ToolRunActivity = {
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
          connectorId:
            typeof ev.payload.connectorId === 'string' ? ev.payload.connectorId : undefined,
          args:
            ev.payload.args &&
            typeof ev.payload.args === 'object' &&
            !Array.isArray(ev.payload.args)
              ? (ev.payload.args as Record<string, unknown>)
              : undefined,
        };
        attachPartOrTopLevel(tool);
        break;
      }

      case 'node.tool.completed': {
        if (!nodeId) break;
        const callId = ev.payload.callId;
        let target: ToolRunActivity | undefined;
        if (callId) {
          const found = byId.get(`${runId}:tool:${nodeId}:${attempt}:${callId}`);
          if (found?.kind === 'tool') target = found;
        } else {
          for (const candidate of Array.from(byId.values()).reverse()) {
            if (
              candidate.kind === 'tool' &&
              candidate.nodeId === nodeId &&
              candidate.attempt === attempt &&
              candidate.status === 'running'
            ) {
              target = candidate;
              break;
            }
          }
        }
        if (target) {
          openText.delete(`${runId}:node:${nodeId}:${attempt}`);
          target.status = ev.payload.failed ? 'failed' : 'completed';
          target.lastSeq = ev.seq;
          target.finishedAt = ev.timestamp;
          if (typeof ev.payload.durationMs === 'number') {
            target.durationMs = ev.payload.durationMs;
          }
          if (typeof ev.payload.summary === 'string') {
            target.summary = ev.payload.summary;
          }
          if (ev.payload.result !== undefined) {
            target.result = ev.payload.result;
          }
          if (typeof ev.payload.error === 'string') {
            target.error = ev.payload.error;
          }
        }
        break;
      }

      case 'edge.traversed': {
        const edgeId = ev.payload.edgeId;
        if (!edgeId) break;
        upsert(
          projectEdgeTransition(
            runId,
            {
              seq: ev.seq,
              timestamp: ev.timestamp,
              edgeId,
              fromNodeId:
                ev.payload.fromNodeId ??
                (typeof ev.payload.source === 'string' ? ev.payload.source : undefined),
              toNodeId:
                ev.payload.toNodeId ??
                (typeof ev.payload.target === 'string' ? ev.payload.target : undefined),
              label: ev.payload.label,
              isRework: ev.payload.isRework,
            },
            dsl,
          ),
        );
        break;
      }

      case 'artifact.created': {
        const art = ev.payload.artifact as ArtifactRefDto | undefined;
        if (!art?.artifactId) break;
        const meta = nodeId ? getNodeMeta(dsl, nodeId) : { name: '智能体' };
        const artifactActivity: ArtifactRunActivity = {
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
        };
        attachPartOrTopLevel(artifactActivity);
        break;
      }

      case 'human.waiting': {
        if (!nodeId) break;
        const meta = getNodeMeta(dsl, nodeId);
        const taskFromList = pendingHumanTasks.find(
          (t) =>
            t.runId === runId &&
            (ev.payload.taskId ? t.taskId === ev.payload.taskId : t.nodeId === nodeId && t.attempt === attempt),
        );
        const task: HumanTaskDto | undefined =
          taskFromList ??
          (ev.payload.taskId
            ? {
                taskId: ev.payload.taskId,
                runId,
                nodeId,
                nodeLabel: ev.payload.nodeLabel ?? meta.name,
                attempt,
                status: 'pending',
                prompt: ev.payload.prompt ?? '等待人工确认',
                formSchema: ev.payload.formSchema ?? [],
                context: ev.payload.context ?? {},
                createdAt: ev.timestamp,
                seq: ev.seq,
              }
            : undefined);
        upsert<HumanRunActivity>({
          id: `${runId}:human:${nodeId}:${attempt}`,
          runId,
          kind: 'human',
          nodeId,
          attempt,
          actor: { id: nodeId, name: meta.name, role: 'human' },
          status: task?.status === 'pending' ? 'waiting_human' : (task?.status ?? 'waiting_human'),
          firstSeq: ev.seq,
          lastSeq: ev.seq,
          startedAt: ev.timestamp,
          humanTask: task,
          summary: ev.payload.prompt ?? task?.prompt,
        });
        break;
      }

      case 'human.resolved': {
        if (!nodeId) break;
        const existing = byId.get(`${runId}:human:${nodeId}:${attempt}`);
        if (existing && existing.kind === 'human') {
          existing.status = 'resolved';
          existing.lastSeq = ev.seq;
          existing.finishedAt = ev.timestamp;
          if (existing.humanTask) {
            existing.humanTask = {
              ...existing.humanTask,
              status: 'resolved',
              response: ev.payload.response,
              resolvedAt: ev.timestamp,
            };
          }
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
      const attemptFirstSeq = att.firstSeq ?? seq;
      const attemptLastSeq = att.lastSeq ?? attemptFirstSeq;
      activities.push({
        id: `${runId}:node:${nodeId}:${att.attempt}`,
        runId,
        kind: 'agent',
        nodeId,
        attempt: att.attempt,
        actor: { id: nodeId, name: meta.name, role: meta.role },
        status,
        firstSeq: attemptFirstSeq,
        lastSeq: attemptLastSeq,
        startedAt: att.startedAt,
        finishedAt: att.finishedAt,
        durationMs: att.durationMs,
        content: att.streamingText,
        parts: [
          ...att.toolCalls.map((tool) => {
            const id = `${runId}:legacy:${nodeId}:${att.attempt}:tool:${tool.callId}`;
            const activity: ToolRunActivity = {
              id,
              runId,
              nodeId,
              attempt: att.attempt,
              kind: 'tool',
              actor: { id: nodeId, name: meta.name },
              status: tool.status,
              firstSeq: attemptFirstSeq,
              lastSeq: attemptLastSeq,
              startedAt: tool.startedAt,
              finishedAt: tool.finishedAt,
              durationMs: tool.durationMs,
              toolName: tool.toolName,
              callId: tool.callId,
              summary: tool.summary,
              connectorId: tool.connectorId,
              args: tool.args,
              result: tool.result,
              error: tool.error,
            };
            return { kind: 'activity' as const, id, activity };
          }),
          ...(att.streamingText
            ? [
                {
                  kind: 'text' as const,
                  id: `${runId}:legacy:${nodeId}:${att.attempt}:text`,
                  text: att.streamingText,
                },
              ]
            : []),
          ...att.artifacts.map((artifact) => {
            const id = `${runId}:artifact:${artifact.artifactId}`;
            const activity: ArtifactRunActivity = {
              id,
              runId,
              nodeId,
              attempt: att.attempt,
              kind: 'artifact',
              actor: { id: nodeId, name: meta.name },
              status: 'completed',
              firstSeq: attemptFirstSeq,
              lastSeq: attemptLastSeq,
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

  for (const tr of snapshot.edgeTransitions ?? []) {
    activities.push(projectEdgeTransition(runId, tr, dsl));
  }

  const allHumanTasks = selectRunHumanTasks(snapshot, pendingHumanTasks).filter(
    (t) => t.runId === runId,
  );
  for (const task of allHumanTasks) {
    activities.push(projectHumanTaskActivity(runId, task, dsl, seq));
    seq += 1;
  }

  return activities.sort((a, b) => a.firstSeq - b.firstSeq);
}

const invocationCache = new WeakMap<InvocationState, AgentRunActivity>();

function projectInvocation(runId: string, inv: InvocationState): AgentRunActivity {
  const cached = invocationCache.get(inv);
  if (cached) return cached;
  const actor: RunActivityActor = { id: inv.agentId, name: inv.name, role: inv.role };
  const lastSeq = inv.lastSeq ?? inv.firstSeq;
  const parts: RunActivityPart[] = inv.parts.map((part) => {
    if (part.kind === 'text') return part;
    if (part.kind === 'tool') {
      const activity: ToolRunActivity = {
        id: part.id,
        runId,
        kind: 'tool',
        nodeId: inv.nodeId,
        attempt: inv.attempt,
        invocationId: inv.invocationId,
        actor,
        toolName: part.tool.toolName,
        callId: part.tool.callId,
        status: part.tool.status,
        summary: part.tool.summary,
        connectorId: part.tool.connectorId,
        args: part.tool.args,
        result: part.tool.result,
        error: part.tool.error,
        durationMs: part.tool.durationMs,
        firstSeq: inv.firstSeq,
        lastSeq,
        startedAt: part.tool.startedAt,
        finishedAt: part.tool.finishedAt,
      };
      return { kind: 'activity', id: part.id, activity };
    }
    const activity: ArtifactRunActivity = {
      id: part.id,
      runId,
      kind: 'artifact',
      nodeId: inv.nodeId,
      attempt: inv.attempt,
      invocationId: inv.invocationId,
      actor,
      status: 'completed',
      firstSeq: inv.firstSeq,
      lastSeq,
      artifact: part.artifact,
    };
    return { kind: 'activity', id: part.id, activity };
  });

  const activity: AgentRunActivity = {
    id: inv.invocationId,
    runId,
    kind: 'agent',
    nodeId: inv.nodeId,
    attempt: inv.attempt,
    invocationId: inv.invocationId,
    groupId: inv.groupId,
    ordinal: inv.ordinal,
    supervisorTurn: inv.supervisorTurn,
    actor,
    status: inv.status,
    firstSeq: inv.firstSeq,
    lastSeq,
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
  const activities: RunActivity[] = [];

  // 1. Structured edge transitions directly from snapshot (no recursive event re-projection!)
  for (const tr of snapshot.edgeTransitions ?? []) {
    activities.push(projectEdgeTransition(runId, tr, dsl));
  }

  // 2. Materialized human tasks (merged with optional fallback tasks)
  const allHumanTasks = selectRunHumanTasks(snapshot, pendingHumanTasks).filter(
    (t) => t.runId === runId,
  );
  let fallbackHumanSeq = snapshot.appliedSeq + 1;
  for (const task of allHumanTasks) {
    activities.push(projectHumanTaskActivity(runId, task, dsl, fallbackHumanSeq++));
  }

  // 3. Invocations and collaboration groups
  const invocations = Object.values(snapshot.invocations ?? {});
  const byId = new Map(invocations.map((inv) => [inv.invocationId, projectInvocation(runId, inv)]));

  for (const inv of invocations) {
    if (!inv.groupId) {
      activities.push(byId.get(inv.invocationId)!);
    }
  }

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
      lastSeq: group.lastSeq ?? group.firstSeq,
      error: group.error,
      members,
    });
  }

  return activities.sort((a, b) => a.firstSeq - b.firstSeq);
}
