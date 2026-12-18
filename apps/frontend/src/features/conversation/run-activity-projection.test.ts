import { describe, expect, it } from 'vitest';
import type { ExecutionEvent } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { projectRunActivities } from './run-activity-projection';

const dsl: WorkflowDSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_test',
  meta: { name: '测试流程', tags: [] },
  inputs: [],
  outputs: [],
  flowStateSchema: [],
  layout: {},
  nodes: [
    { id: 'nd_start', type: 'start', label: '开始', config: { trigger: 'chat', inputs: [] } },
    {
      id: 'nd_calc',
      type: 'agent',
      label: '数据计算 Agent',
      config: {
        agentRef: { workbenchAgentId: 'calc-agent' },
        instructionTemplate: { kind: 'literal', value: '' },
        inputBindings: {},
        artifactBindings: [],
        outputSchema: [],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 500,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    {
      id: 'nd_maintain',
      type: 'agent',
      label: '维护核验 Agent',
      config: {
        agentRef: { workbenchAgentId: 'maintain-agent' },
        instructionTemplate: { kind: 'literal', value: '' },
        inputBindings: {},
        artifactBindings: [],
        outputSchema: [],
        outputExtraction: 'post_parse',
        sessionPolicy: {
          mode: 'reuse_within_run',
          concurrencyMode: 'queue',
          isolationBoundary: 'run',
        },
        executionPolicy: {
          timeoutMs: 60_000,
          retry: {
            maxAttempts: 1,
            backoff: 'exponential',
            initialDelayMs: 500,
            retryOn: ['timeout'],
          },
          onError: 'fail_workflow',
          sideEffectLevel: 'read_only',
        },
      },
    },
    { id: 'nd_end', type: 'end', label: '结束', config: { outputs: [], deliverArtifacts: [] } },
  ],
  edges: [
    { id: 'e_calc_maint', source: 'nd_calc', target: 'nd_maintain', label: '送检' },
    {
      id: 'e_rework',
      source: 'nd_maintain',
      target: 'nd_calc',
      label: '不通过·重取重算',
      isRework: true,
    },
  ],
};

describe('projectRunActivities', () => {
  it('preserves multi-round rework, tool calls, and handoffs in chronological seq order', () => {
    const events: ExecutionEvent[] = [
      {
        eventId: 'ev1',
        runId: 'run_1',
        seq: 1,
        timestamp: '2026-12-17T10:00:00Z',
        nodeId: 'nd_calc',
        attempt: 1,
        type: 'node.started',
        payload: {},
      },
      {
        eventId: 'ev2',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-17T10:00:01Z',
        nodeId: 'nd_calc',
        attempt: 1,
        type: 'node.tool.started',
        payload: { callId: 'tc_1', toolName: 'query_outbound' },
      },
      {
        eventId: 'ev3',
        runId: 'run_1',
        seq: 3,
        timestamp: '2026-12-17T10:00:02Z',
        nodeId: 'nd_calc',
        attempt: 1,
        type: 'node.tool.completed',
        payload: { callId: 'tc_1', summary: '获取 320 条出库记录' },
      },
      {
        eventId: 'ev4',
        runId: 'run_1',
        seq: 4,
        timestamp: '2026-12-17T10:00:03Z',
        nodeId: 'nd_calc',
        attempt: 1,
        type: 'node.completed',
        payload: { output: { summary: '第1轮：实发320，开票300，差异6.25%' } },
      },
      {
        eventId: 'ev5',
        runId: 'run_1',
        seq: 5,
        timestamp: '2026-12-17T10:00:04Z',
        type: 'edge.traversed',
        payload: { edgeId: 'e_calc_maint' },
      },
      {
        eventId: 'ev6',
        runId: 'run_1',
        seq: 6,
        timestamp: '2026-12-17T10:00:05Z',
        nodeId: 'nd_maintain',
        attempt: 1,
        type: 'node.started',
        payload: {},
      },
      {
        eventId: 'ev7',
        runId: 'run_1',
        seq: 7,
        timestamp: '2026-12-17T10:00:06Z',
        nodeId: 'nd_maintain',
        attempt: 1,
        type: 'node.completed',
        payload: { output: { summary: '差异超标，需重算' } },
      },
      {
        eventId: 'ev8',
        runId: 'run_1',
        seq: 8,
        timestamp: '2026-12-17T10:00:07Z',
        type: 'edge.traversed',
        payload: { edgeId: 'e_rework' },
      },
      {
        eventId: 'ev9',
        runId: 'run_1',
        seq: 9,
        timestamp: '2026-12-17T10:00:08Z',
        nodeId: 'nd_calc',
        attempt: 2,
        type: 'node.started',
        payload: {},
      },
      {
        eventId: 'ev10',
        runId: 'run_1',
        seq: 10,
        timestamp: '2026-12-17T10:00:09Z',
        nodeId: 'nd_calc',
        attempt: 2,
        type: 'node.completed',
        payload: { output: { summary: '第2轮：实发320，开票320，差异0%' } },
      },
    ];

    const activities = projectRunActivities({ runId: 'run_1', events, dsl });
    const agentActs = activities.filter((a) => a.kind === 'agent');
    expect(agentActs).toHaveLength(3);
    expect(agentActs[0]?.id).toBe('run_1:node:nd_calc:1');
    expect(agentActs[0]?.summary).toContain('第1轮');
    expect(agentActs[2]?.id).toBe('run_1:node:nd_calc:2');
    expect(agentActs[2]?.summary).toContain('第2轮');

    const reworkHandoff = activities.find((a) => a.kind === 'handoff' && a.isRework);
    expect(reworkHandoff?.edgeId).toBe('e_rework');
    expect(reworkHandoff?.actor.name).toBe('维护核验 Agent → 数据计算 Agent');

    const toolAct = activities.find((a) => a.kind === 'tool');
    expect(toolAct?.status).toBe('completed');
    expect(toolAct?.toolName).toBe('query_outbound');
  });

  it('keeps parallel agent streams independent', () => {
    const events: ExecutionEvent[] = [
      {
        eventId: 'p1',
        runId: 'run_p',
        seq: 1,
        timestamp: '2026-12-17T10:00:00Z',
        nodeId: 'nd_calc',
        attempt: 1,
        type: 'node.started',
        payload: {},
      },
      {
        eventId: 'p2',
        runId: 'run_p',
        seq: 2,
        timestamp: '2026-12-17T10:00:01Z',
        nodeId: 'nd_maintain',
        attempt: 1,
        type: 'node.started',
        payload: {},
      },
      {
        eventId: 'p3',
        runId: 'run_p',
        seq: 3,
        timestamp: '2026-12-17T10:00:02Z',
        nodeId: 'nd_calc',
        attempt: 1,
        type: 'node.output.delta',
        payload: { delta: '计算中...' },
      },
      {
        eventId: 'p4',
        runId: 'run_p',
        seq: 4,
        timestamp: '2026-12-17T10:00:03Z',
        nodeId: 'nd_maintain',
        attempt: 1,
        type: 'node.output.delta',
        payload: { delta: '核验中...' },
      },
    ];

    const activities = projectRunActivities({ runId: 'run_p', events, dsl });
    expect(activities[0]?.content).toBe('计算中...');
    expect(activities[1]?.content).toBe('核验中...');
  });
  it('keeps ordered text and owned tool parts stable through interleaved events', () => {
    const event = (
      seq: number,
      nodeId: string,
      type: ExecutionEvent['type'],
      payload: ExecutionEvent['payload'] = {},
    ): ExecutionEvent => ({
      eventId: `ev_${seq}`,
      runId: 'run_parts',
      seq,
      timestamp: '2026-12-17T10:00:00Z',
      nodeId,
      attempt: 1,
      type,
      payload,
    });
    const events = [
      event(1, 'nd_calc', 'node.started'),
      event(2, 'nd_maintain', 'node.started'),
      event(3, 'nd_calc', 'node.output.delta', { delta: 'before ' }),
      event(4, 'nd_maintain', 'node.output.delta', { delta: 'B1' }),
      event(5, 'nd_calc', 'node.output.delta', { delta: 'tool' }),
      event(6, 'nd_calc', 'node.tool.started', { callId: 'same', toolName: 'query' }),
      event(7, 'nd_maintain', 'node.tool.started', { callId: 'same', toolName: 'check' }),
      event(8, 'nd_maintain', 'node.tool.completed', { callId: 'same' }),
      event(9, 'nd_calc', 'node.tool.completed', { callId: 'same', summary: 'done' }),
      event(10, 'nd_calc', 'node.output.delta', { delta: 'after tool' }),
      event(11, 'nd_maintain', 'node.output.delta', { delta: 'B2' }),
      event(12, 'nd_maintain', 'node.completed'),
    ];
    const project = (input: ExecutionEvent[]) =>
      projectRunActivities({ runId: 'run_parts', events: input, dsl }).filter(
        (activity) => activity.kind === 'agent',
      );
    const earlier = project(events.slice(0, 7));
    const [calc, maintain] = project([...events].reverse().concat(events[3]!));
    expect(calc?.id).toBe(earlier[0]?.id);
    expect(maintain?.id).toBe(earlier[1]?.id);
    expect(calc?.parts?.map((part) => part.kind)).toEqual(['text', 'activity', 'text']);
    expect(calc?.parts?.[0]).toMatchObject({ kind: 'text', text: 'before tool' });
    expect(calc?.parts?.[1]).toMatchObject({
      kind: 'activity',
      activity: { toolName: 'query', status: 'completed', summary: 'done' },
    });
    expect(calc?.parts?.[2]).toMatchObject({ kind: 'text', text: 'after tool' });
    expect(maintain?.parts?.[0]).toMatchObject({ kind: 'text', text: 'B1' });
    expect(maintain?.parts?.[1]).toMatchObject({
      kind: 'activity',
      activity: { toolName: 'check', status: 'completed' },
    });
    expect(maintain?.parts?.[2]).toMatchObject({ kind: 'text', text: 'B2' });
    expect(maintain?.status).toBe('succeeded');
    expect(calc?.status).toBe('running');
  });
});

it('projects 10,000 interleaved deltas from the incremental snapshot with stable untouched member identity', async () => {
  const { createInitialSnapshot, reduceExecutionEvent, reduceExecutionEvents } =
    await import('@studio/contracts');
  const runId = 'perf-run';
  const members = ['A', 'B'].map((id) => ({
    invocationId: id,
    nodeExecutionId: 'occurrence',
    nodeId: 'sup',
    attempt: 1,
    techAttempt: 1,
    agentId: 'same',
    name: id,
    role: 'member' as const,
    groupId: 'g',
  }));
  const events: ExecutionEvent[] = [];
  const push = (type: ExecutionEvent['type'], payload: Record<string, unknown>) =>
    events.push({
      runId,
      eventId: String(events.length + 1),
      seq: events.length + 1,
      timestamp: '2026-12-18T00:00:00Z',
      type,
      payload,
    });
  push('group.started', { groupId: 'g', mode: 'parallel', members });
  for (const member of members) push('invocation.started', { invocation: member });
  for (let i = 0; i < 10000; i++) {
    const id = i % 2 ? 'A' : 'B';
    push('node.output.delta', { invocationId: id, partId: id + ':text', delta: id });
  }
  const snapshot = reduceExecutionEvents(createInitialSnapshot(runId, 'w', 'v'), events);
  const start = performance.now();
  const replay = projectRunActivities({ runId, events });
  const replayMs = performance.now() - start;
  const snapshotStart = performance.now();
  const projected = projectRunActivities({ runId, snapshot, events });
  const projectedMs = performance.now() - snapshotStart;
  expect(projected).toEqual(replay);
  expect(projected[0]?.members?.map((m) => m.content?.length)).toEqual([5000, 5000]);
  const next = reduceExecutionEvent(snapshot, {
    runId,
    eventId: 'new',
    seq: events.length + 1,
    timestamp: '2026-12-18T00:00:00Z',
    type: 'node.output.delta',
    payload: { invocationId: 'B', partId: 'B:text', delta: 'B' },
  });
  const incremental = projectRunActivities({ runId, snapshot: next, events });
  expect(incremental[0]?.members?.[0]).toBe(projected[0]?.members?.[0]);
  expect(incremental[0]?.members?.[1]?.content?.length).toBe(5001);
  console.info(
    '10k-event projection benchmark (Node, not browser FPS): replay=%dms normalized=%dms',
    replayMs.toFixed(2),
    projectedMs.toFixed(2),
  );
});
