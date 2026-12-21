import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  reduceExecutionEvents,
  upcastExecutionEvent,
  type ExecutionEvent,
} from '@studio/contracts';
import type { WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';
import {
  selectCanvasEdgeVM,
  selectCanvasNodeVM,
  selectInspectorVM,
  selectReplaySnapshot,
  selectRunMetrics,
  selectTraceTreeVM,
} from './view-models';

const conditionNode: WorkflowNode = {
  id: 'nd_cond',
  type: 'condition',
  label: '结果判断',
  config: {
    branches: [
      { id: 'pass', label: '核验通过', priority: 1, condition: { kind: 'expr', lang: 'feel', expression: 'true' } },
      { id: 'rework', label: '退回重算', priority: 2, condition: { kind: 'expr', lang: 'feel', expression: 'false' } },
    ],
    defaultBranchId: 'rework',
  },
};

const sampleDsl: WorkflowDSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_vm',
  meta: { name: 'ViewModel 测试流程', tags: [] },
  inputs: [],
  outputs: [],
  flowStateSchema: [],
  layout: {},
  nodes: [
    { id: 'nd_start', type: 'start', label: '开始', config: { trigger: 'chat', inputs: [] } },
    {
      id: 'nd_sup',
      type: 'supervisor',
      label: '协调主管',
      config: {
        supervisorAgentRef: { workbenchAgentId: 'sup-agent' },
        workerAgentRefs: [{ workbenchAgentId: 'worker-a' }, { workbenchAgentId: 'worker-b' }],
        collaborationMode: 'parallel',
        maxRounds: 3,
      },
    } as unknown as WorkflowNode,
    conditionNode,
    {
      id: 'nd_human',
      type: 'human',
      label: '人工审批',
      config: { mode: 'approve', title: '请确认', formSchema: [] },
    } as unknown as WorkflowNode,
    { id: 'nd_end', type: 'end', label: '结束', config: { outputs: [], deliverArtifacts: [] } },
  ],
  edges: [
    { id: 'e_1', source: 'nd_start', target: 'nd_sup', label: '启动' },
    { id: 'e_rework', source: 'nd_cond', target: 'nd_sup', label: '返工', isRework: true },
  ],
};

function ev(
  seq: number,
  type: ExecutionEvent['type'],
  payload: Record<string, unknown> = {},
  extra: Partial<{ nodeId: string; attempt: number }> = {},
): ExecutionEvent {
  return upcastExecutionEvent({
    eventId: `ev_${seq}`,
    runId: 'run_vm',
    seq,
    timestamp: `2026-12-18T00:00:${String(seq % 60).padStart(2, '0')}Z`,
    type,
    payload,
    ...extra,
  });
}

describe('runtime ViewModel pure selectors', () => {
  it('selectCanvasNodeVM and selectCanvasEdgeVM isolate design mode and project live focus/status', () => {
    const events: ExecutionEvent[] = [
      ev(1, 'workflow.started'),
      ev(2, 'edge.traversed', { edgeId: 'e_1' }),
      ev(3, 'node.started', {}, { nodeId: 'nd_cond', attempt: 1 }),
      ev(
        4,
        'node.completed',
        { output: { matchedBranch: 'pass' }, durationMs: 320 },
        { nodeId: 'nd_cond', attempt: 1 },
      ),
    ];
    const snapshot = reduceExecutionEvents(createInitialSnapshot('run_vm', 'wf_vm', 'v1'), events);

    const designNode = selectCanvasNodeVM({
      dslNode: conditionNode,
      snapshot,
      mode: 'design',
      focus: { runId: 'run_vm', target: { kind: 'node', id: 'nd_cond' } },
    });
    expect(designNode.status).toBe('pending');
    expect(designNode.matchedBranchLabel).toBeNull();
    expect(designNode.isFocused).toBe(false);

    const liveNode = selectCanvasNodeVM({
      dslNode: conditionNode,
      snapshot,
      mode: 'live',
      focus: { runId: 'run_vm', target: { kind: 'node', id: 'nd_cond' } },
    });
    expect(liveNode.status).toBe('succeeded');
    expect(liveNode.matchedBranchLabel).toBe('核验通过');
    expect(liveNode.latestDurationMs).toBe(320);
    expect(liveNode.isFocused).toBe(true);
    expect(liveNode.hasOtherFocus).toBe(false);

    const liveEdge = selectCanvasEdgeVM({
      edgeId: 'e_1',
      snapshot,
      mode: 'live',
      focus: { runId: 'run_vm', target: { kind: 'edge', id: 'e_1' } },
    });
    expect(liveEdge.traversedCount).toBe(1);
    expect(liveEdge.isTraversed).toBe(true);
    expect(liveEdge.isFocused).toBe(true);
  });

  it('selectTraceTreeVM and selectInspectorVM project collaboration groups, invocations, and materialized human tasks', () => {
    const members = [
      {
        invocationId: 'inv_a',
        nodeExecutionId: 'ne_1',
        nodeId: 'nd_sup',
        attempt: 1,
        techAttempt: 1,
        agentId: 'worker-a',
        name: '财务分析员',
        role: 'member' as const,
        groupId: 'grp_1',
      },
      {
        invocationId: 'inv_b',
        nodeExecutionId: 'ne_1',
        nodeId: 'nd_sup',
        attempt: 1,
        techAttempt: 1,
        agentId: 'worker-b',
        name: '风控核验员',
        role: 'member' as const,
        groupId: 'grp_1',
      },
    ];
    const events: ExecutionEvent[] = [
      ev(1, 'workflow.started'),
      ev(2, 'node.started', {}, { nodeId: 'nd_sup', attempt: 1 }),
      ev(3, 'group.started', { groupId: 'grp_1', mode: 'parallel', members }),
      ev(4, 'invocation.started', { invocation: members[0], input: { batch: 'B2026' } }),
      ev(5, 'node.output.delta', { invocationId: 'inv_a', partId: 'p1', delta: '完成对账' }),
      ev(6, 'invocation.completed', { invocationId: 'inv_a', output: { ok: true }, durationMs: 120 }),
      ev(7, 'edge.traversed', { edgeId: 'e_rework' }),
      ev(
        8,
        'human.waiting',
        { taskId: 'ht_1', nodeLabel: '人工审批', prompt: '请确认差异', formSchema: [], context: {} },
        { nodeId: 'nd_human', attempt: 1 },
      ),
    ];
    const snapshot = reduceExecutionEvents(createInitialSnapshot('run_vm', 'wf_vm', 'v1'), events);

    const trace = selectTraceTreeVM({
      dsl: sampleDsl,
      snapshot,
      focus: {
        runId: 'run_vm',
        target: { kind: 'activity', id: 'inv_a', nodeId: 'nd_sup', attempt: 1 },
      },
    });
    const supNode = trace.find((n) => n.nodeId === 'nd_sup');
    expect(supNode?.attempts[0]?.groups).toHaveLength(1);
    expect(supNode?.attempts[0]?.groups[0]?.members[0]).toMatchObject({
      invocationId: 'inv_a',
      name: '财务分析员',
      status: 'succeeded',
      isSelected: true,
    });

    const inspector = selectInspectorVM({
      dsl: sampleDsl,
      snapshot,
      nodeId: 'nd_sup',
      invocationId: 'inv_a',
    });
    expect(inspector?.attempts[0]?.input).toEqual({ batch: 'B2026' });
    expect(inspector?.attempts[0]?.streamingText).toBe('完成对账');

    const humanInspector = selectInspectorVM({
      dsl: sampleDsl,
      snapshot,
      nodeId: 'nd_human',
    });
    expect(humanInspector?.activeHumanTask?.taskId).toBe('ht_1');

    const metrics = selectRunMetrics(sampleDsl, snapshot);
    expect(metrics.reworkCount).toBe(1);
    expect(metrics.appliedSeq).toBe(8);
  });

  it('selectReplaySnapshot uses keyframe cache and matches full reduction at every cursor', () => {
    const events: ExecutionEvent[] = [ev(1, 'workflow.started')];
    for (let i = 2; i <= 125; i++) {
      events.push(
        ev(i, 'node.output.delta', { delta: `c${i}` }, { nodeId: 'nd_sup', attempt: 1 }),
      );
    }

    const expectedAt120 = reduceExecutionEvents(
      createInitialSnapshot('run_vm', 'wf_vm', 'v1'),
      events.slice(0, 120),
    );
    const cached120 = selectReplaySnapshot({
      runId: 'run_vm',
      workflowId: 'wf_vm',
      workflowVersionId: 'v1',
      events,
      cursor: 120,
    });
    expect(cached120).toEqual(expectedAt120);

    // Scrubbing backward to 73 reuses keyframe at 50
    const expectedAt73 = reduceExecutionEvents(
      createInitialSnapshot('run_vm', 'wf_vm', 'v1'),
      events.slice(0, 73),
    );
    const cached73 = selectReplaySnapshot({
      runId: 'run_vm',
      workflowId: 'wf_vm',
      workflowVersionId: 'v1',
      events,
      cursor: 73,
    });
    expect(cached73).toEqual(expectedAt73);

    const zero = selectReplaySnapshot({
      runId: 'run_vm',
      workflowId: 'wf_vm',
      workflowVersionId: 'v1',
      events,
      cursor: 0,
    });
    expect(zero.appliedSeq).toBe(0);
  });
});
