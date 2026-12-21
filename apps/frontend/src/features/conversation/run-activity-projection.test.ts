import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  reduceExecutionEvent,
  reduceExecutionEvents,
  upcastExecutionEvent,
  type ExecutionEvent,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  isMeaningfulHandoff,
  projectRunActivities,
  selectTimelineRounds,
  selectTimelineSummary,
} from './run-activity-projection';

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

function makeEvent(
  runId: string,
  seq: number,
  type: ExecutionEvent['type'],
  payload: Record<string, unknown> = {},
  extra: Partial<{ nodeId: string; attempt: number }> = {},
): ExecutionEvent {
  return upcastExecutionEvent({
    eventId: `ev_${seq}`,
    runId,
    seq,
    timestamp: `2026-12-17T10:00:${String(seq % 60).padStart(2, '0')}Z`,
    type,
    payload,
    ...extra,
  });
}

describe('projectRunActivities', () => {
  it('preserves multi-round rework, nested tool parts (without top-level duplicates), and handoffs in chronological seq order', () => {
    const events: ExecutionEvent[] = [
      makeEvent('run_1', 1, 'node.started', {}, { nodeId: 'nd_calc', attempt: 1 }),
      makeEvent(
        'run_1',
        2,
        'node.tool.started',
        { callId: 'tc_1', toolName: 'query_outbound' },
        { nodeId: 'nd_calc', attempt: 1 },
      ),
      makeEvent(
        'run_1',
        3,
        'node.tool.completed',
        { callId: 'tc_1', summary: '获取 320 条出库记录' },
        { nodeId: 'nd_calc', attempt: 1 },
      ),
      makeEvent(
        'run_1',
        4,
        'node.completed',
        { output: { summary: '第1轮：实发320，开票300，差异6.25%' } },
        { nodeId: 'nd_calc', attempt: 1 },
      ),
      makeEvent('run_1', 5, 'edge.traversed', { edgeId: 'e_calc_maint' }),
      makeEvent('run_1', 6, 'node.started', {}, { nodeId: 'nd_maintain', attempt: 1 }),
      makeEvent(
        'run_1',
        7,
        'node.completed',
        { output: { summary: '差异超标，需重算' } },
        { nodeId: 'nd_maintain', attempt: 1 },
      ),
      makeEvent('run_1', 8, 'edge.traversed', { edgeId: 'e_rework' }),
      makeEvent('run_1', 9, 'node.started', {}, { nodeId: 'nd_calc', attempt: 2 }),
      makeEvent(
        'run_1',
        10,
        'node.completed',
        { output: { summary: '第2轮：实发320，开票320，差异0%' } },
        { nodeId: 'nd_calc', attempt: 2 },
      ),
    ];

    const activities = projectRunActivities({ runId: 'run_1', events, dsl });
    const agentActs = activities.filter((a) => a.kind === 'agent');
    expect(agentActs).toHaveLength(3);
    expect(agentActs[0]?.id).toBe('run_1:node:nd_calc:1');
    expect(agentActs[0]?.summary).toContain('第1轮');
    expect(agentActs[2]?.id).toBe('run_1:node:nd_calc:2');
    expect(agentActs[2]?.summary).toContain('第2轮');

    const reworkHandoff = activities.find((a) => a.kind === 'handoff' && a.isRework);
    expect(reworkHandoff?.kind).toBe('handoff');
    if (reworkHandoff?.kind === 'handoff') {
      expect(reworkHandoff.edgeId).toBe('e_rework');
      expect(reworkHandoff.actor.name).toBe('维护核验 Agent → 数据计算 Agent');
    }

    // Owned tool activity lives strictly inside agent.parts with zero top-level duplication
    expect(activities.filter((a) => a.kind === 'tool')).toHaveLength(0);
    const toolPart = agentActs[0]?.parts?.find((p) => p.kind === 'activity');
    expect(toolPart?.kind).toBe('activity');
    if (toolPart?.kind === 'activity' && toolPart.activity.kind === 'tool') {
      expect(toolPart.activity.status).toBe('completed');
      expect(toolPart.activity.toolName).toBe('query_outbound');
    }

    // Snapshot-only projection produces chronologically interleaved timeline without events array
    const snapshot = reduceExecutionEvents(createInitialSnapshot('run_1', 'wf_test', 'v1'), events);
    const fromSnapshot = projectRunActivities({ runId: 'run_1', snapshot, dsl });
    expect(
      fromSnapshot.map((a) =>
        a.kind === 'handoff'
          ? `handoff:${a.edgeId}`
          : a.kind === 'agent'
            ? `agent:${a.nodeId}#${a.attempt}`
            : `${a.kind}:${a.id}`,
      ),
    ).toEqual([
      'agent:nd_calc#1',
      'handoff:e_calc_maint',
      'agent:nd_maintain#1',
      'handoff:e_rework',
      'agent:nd_calc#2',
    ]);
    const summary = selectTimelineSummary(fromSnapshot, null, 'run_1');
    expect(summary.uniqueAgentCount).toBe(2);
    expect(summary.countLabel).toContain('2');

    // Round grouping separates round 1 and round 2 via rework trigger
    const rounds = selectTimelineRounds(fromSnapshot);
    expect(rounds).toHaveLength(2);
    expect(rounds[0]?.round).toBe(1);
    expect(rounds[0]?.label).toBe('第 1 轮 · 初始执行');
    expect(rounds[0]?.reworkTrigger).toBeUndefined();
    expect(rounds[1]?.round).toBe(2);
    expect(rounds[1]?.label).toBe('第 2 轮 · 整改复核');
    expect(rounds[1]?.reworkTrigger?.edgeId).toBe('e_rework');
  });

  it('preserves tool call args, result, durationMs, and connectorId across legacy and snapshot projections', () => {
    const events: ExecutionEvent[] = [
      makeEvent('run_tools', 1, 'node.started', {}, { nodeId: 'nd_calc', attempt: 1 }),
      makeEvent(
        'run_tools',
        2,
        'node.tool.started',
        {
          callId: 'tc_payload',
          toolName: 'query_outbound_batch_detail',
          connectorId: 'conn_erp',
          args: { batchId: 'BATCH-2026-001', revision: 1 },
        },
        { nodeId: 'nd_calc', attempt: 1 },
      ),
      makeEvent(
        'run_tools',
        3,
        'node.tool.completed',
        {
          callId: 'tc_payload',
          summary: '拉取 1,200 件出库明细',
          durationMs: 145,
          result: { shippedQty: 1200, billedQty: 1125 },
        },
        { nodeId: 'nd_calc', attempt: 1 },
      ),
      makeEvent('run_tools', 4, 'node.completed', { output: { summary: '完成' } }, { nodeId: 'nd_calc', attempt: 1 }),
    ];

    const fromEvents = projectRunActivities({ runId: 'run_tools', events, dsl });
    const snapshot = reduceExecutionEvents(createInitialSnapshot('run_tools', 'wf_test', 'v1'), events);
    const fromSnapshot = projectRunActivities({ runId: 'run_tools', snapshot, dsl });

    for (const projected of [fromEvents, fromSnapshot]) {
      const agent = projected.find((a) => a.kind === 'agent');
      const toolPart = agent?.kind === 'agent'
        ? agent.parts?.find((p) => p.kind === 'activity' && p.activity.kind === 'tool')
        : undefined;
      expect(toolPart?.kind).toBe('activity');
      if (toolPart?.kind === 'activity' && toolPart.activity.kind === 'tool') {
        expect(toolPart.activity.connectorId).toBe('conn_erp');
        expect(toolPart.activity.args).toEqual({ batchId: 'BATCH-2026-001', revision: 1 });
        expect(toolPart.activity.result).toEqual({ shippedQty: 1200, billedQty: 1125 });
        expect(toolPart.activity.durationMs).toBe(145);
      }
    }
  });

  it('keeps parallel agent streams independent', () => {
    const events: ExecutionEvent[] = [
      makeEvent('run_p', 1, 'node.started', {}, { nodeId: 'nd_calc', attempt: 1 }),
      makeEvent('run_p', 2, 'node.started', {}, { nodeId: 'nd_maintain', attempt: 1 }),
      makeEvent('run_p', 3, 'node.output.delta', { delta: '计算中...' }, { nodeId: 'nd_calc', attempt: 1 }),
      makeEvent('run_p', 4, 'node.output.delta', { delta: '核验中...' }, { nodeId: 'nd_maintain', attempt: 1 }),
    ];

    const activities = projectRunActivities({ runId: 'run_p', events, dsl });
    expect(activities[0]?.kind === 'agent' && activities[0].content).toBe('计算中...');
    expect(activities[1]?.kind === 'agent' && activities[1].content).toBe('核验中...');
  });

  it('keeps ordered text and owned tool parts stable through interleaved events', () => {
    const event = (
      seq: number,
      nodeId: string,
      type: ExecutionEvent['type'],
      payload: Record<string, unknown> = {},
    ): ExecutionEvent => makeEvent('run_parts', seq, type, payload, { nodeId, attempt: 1 });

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

  it('classifies ordinary sequential handoffs as non-meaningful while keeping conditional branches and rework triggers', () => {
    expect(
      isMeaningfulHandoff({
        id: 'h_plain',
        runId: 'run_h',
        kind: 'handoff',
        firstSeq: 1,
        lastSeq: 1,
        edgeId: 'e1',
        sourceNodeId: 'nd_a',
        targetNodeId: 'nd_b',
        isRework: false,
        status: 'succeeded',
        actor: { id: 'system', name: 'A → B' },
      }),
    ).toBe(false);

    expect(
      isMeaningfulHandoff({
        id: 'h_branch',
        runId: 'run_h',
        kind: 'handoff',
        firstSeq: 2,
        lastSeq: 2,
        edgeId: 'e2',
        edgeLabel: '差异率 <= 2%',
        sourceNodeId: 'nd_a',
        targetNodeId: 'nd_b',
        isRework: false,
        status: 'succeeded',
        actor: { id: 'system', name: 'A → B' },
      }),
    ).toBe(true);

    expect(
      isMeaningfulHandoff({
        id: 'h_rework',
        runId: 'run_h',
        kind: 'handoff',
        firstSeq: 3,
        lastSeq: 3,
        edgeId: 'e3',
        sourceNodeId: 'nd_b',
        targetNodeId: 'nd_a',
        isRework: true,
        status: 'succeeded',
        actor: { id: 'system', name: 'B → A' },
      }),
    ).toBe(true);
  });
});

it('projects 10,000 interleaved deltas from the incremental snapshot with stable untouched member identity', () => {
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
    events.push(makeEvent(runId, events.length + 1, type, payload));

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
  expect(projected[0]?.kind).toBe('group');
  if (projected[0]?.kind === 'group') {
    expect(projected[0].members.map((m) => m.content?.length)).toEqual([5000, 5000]);
  }
  const next = reduceExecutionEvent(
    snapshot,
    makeEvent(runId, events.length + 1, 'node.output.delta', {
      invocationId: 'B',
      partId: 'B:text',
      delta: 'B',
    }),
  );
  const incremental = projectRunActivities({ runId, snapshot: next, events });
  if (projected[0]?.kind === 'group' && incremental[0]?.kind === 'group') {
    expect(incremental[0].members[0]).toBe(projected[0].members[0]);
    expect(incremental[0].members[1]?.content?.length).toBe(5001);
  }
  console.info(
    '10k-event projection benchmark (Node, not browser FPS): replay=%dms normalized=%dms',
    replayMs.toFixed(2),
    projectedMs.toFixed(2),
  );
});
