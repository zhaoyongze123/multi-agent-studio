import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  ExecutionEventSchema,
  reduceExecutionEvent,
  reduceExecutionEvents,
  truncateInputSummary,
  truncatePreviewText,
  upcastExecutionEvent,
  upcastRunSnapshot,
  type ExecutionEvent,
  type InvocationIdentity,
  type RunSnapshot,
} from './index.js';

const identity = (id: string, role: InvocationIdentity['role'] = 'member'): InvocationIdentity => ({
  invocationId: id,
  nodeExecutionId: 'occurrence',
  nodeId: role === 'agent' ? 'agent_node' : 'supervisor',
  attempt: 1,
  techAttempt: 1,
  agentId: 'same-agent',
  name: id,
  role,
  groupId: role === 'member' ? 'g' : undefined,
});

const a = identity('A'),
  b = identity('B');

const makeEvents = (
  inputs: Array<[ExecutionEvent['type'], Record<string, unknown>]>,
): ExecutionEvent[] =>
  inputs.map(([type, payload], i) =>
    upcastExecutionEvent({
      eventId: String(i),
      runId: 'r',
      seq: i + 1,
      timestamp: '2026-12-18T00:00:00Z',
      nodeId: 'supervisor',
      attempt: 1,
      type,
      payload,
    }),
  );

describe('invocation event protocol', () => {
  it('keeps ordered planned members, independent tool IDs and text, lastSeq, and immutable replay', () => {
    const events = makeEvents([
      ['group.started', { groupId: 'g', mode: 'parallel', members: [a, b] }],
      ['invocation.started', { invocation: b, input: { task: 'check' } }],
      ['invocation.started', { invocation: a, input: { task: 'query' } }],
      ['node.output.delta', { invocationId: 'A', partId: 'a:1', delta: 'before' }],
      [
        'node.tool.started',
        { invocationId: 'A', partId: 'a:tool', callId: 'same', toolName: 'query' },
      ],
      [
        'node.tool.started',
        { invocationId: 'B', partId: 'b:tool', callId: 'same', toolName: 'check' },
      ],
      [
        'node.tool.completed',
        { invocationId: 'B', partId: 'b:tool', callId: 'same', failed: true },
      ],
      ['node.tool.completed', { invocationId: 'A', partId: 'a:tool', callId: 'same' }],
      ['node.output.delta', { invocationId: 'A', partId: 'a:2', delta: 'after' }],
      ['invocation.completed', { invocationId: 'B', output: {}, durationMs: 1 }],
      ['invocation.completed', { invocationId: 'A', output: {}, durationMs: 2 }],
      ['group.completed', { groupId: 'g' }],
      ['node.output.delta', { invocationId: 'A', partId: 'a:2', delta: 'late' }],
    ]);
    events.forEach((e) => expect(ExecutionEventSchema.safeParse(e).success).toBe(true));
    const init = createInitialSnapshot('r', 'w', 'v');
    const partial = reduceExecutionEvents(init, events.slice(0, 6));
    const snapshot = reduceExecutionEvents(partial, events.slice(6));
    expect(snapshot).toEqual(reduceExecutionEvents(init, events));
    expect(snapshot.groups?.g?.members.map((m) => m.invocationId)).toEqual(['A', 'B']);
    expect(snapshot.invocations?.A?.parts).toMatchObject([
      { kind: 'text', text: 'before' },
      { kind: 'tool', tool: { status: 'completed' } },
      { kind: 'text', text: 'after' },
    ]);
    expect(snapshot.invocations?.A?.input).toEqual({ task: 'query' });
    expect(snapshot.invocations?.A?.firstSeq).toBe(1);
    expect(snapshot.invocations?.A?.lastSeq).toBe(11);
    expect(snapshot.invocations?.B?.parts).toMatchObject([
      { kind: 'tool', tool: { status: 'failed' } },
    ]);
    expect(partial.invocations?.B?.parts).toMatchObject([
      { kind: 'tool', tool: { status: 'running' } },
    ]);
    expect(reduceExecutionEvent(snapshot, events.at(-1)!)).toBe(snapshot);
  });

  it('rejects malformed plans and scoped content', () => {
    const rawInputs: Array<[ExecutionEvent['type'], Record<string, unknown>]> = [
      ['group.started', { groupId: 'g', mode: 'parallel', members: [a, a] }],
      ['node.output.delta', { invocationId: 'A', delta: 'missing part' }],
      ['node.output.delta', { invocationId: 'A', partId: '1', delta: 123 }],
      ['node.tool.started', { invocationId: 'A', partId: '2', callId: 'same' }],
      ['node.tool.completed', { invocationId: 'A', partId: '3', callId: 'same', failed: 'true' }],
      [
        'artifact.created',
        {
          invocationId: 'A',
          partId: '4',
          artifact: {
            artifactId: 'a',
            invocationId: 'B',
            runId: 'r',
            nodeId: 'supervisor',
            attempt: 1,
            name: 'report',
            mimeType: 'text/plain',
            sizeBytes: 1,
            version: 1,
          },
        },
      ],
    ];
    const events = rawInputs.map(([type, payload], i) => ({
      eventId: String(i),
      runId: 'r',
      seq: i + 1,
      timestamp: '2026-12-18T00:00:00Z',
      nodeId: 'supervisor',
      attempt: 1,
      type,
      payload,
    }));
    expect(events.every((e) => !ExecutionEventSchema.safeParse(e).success)).toBe(true);
  });

  it('allows cancelling queued invocations and converges workflow.completed without marking queued as failed', () => {
    const events = makeEvents([
      ['workflow.started', {}],
      ['group.started', { groupId: 'g', mode: 'parallel', members: [a, b] }],
      ['invocation.cancelled', { invocationId: 'A', error: 'Skipped before start' }],
      ['workflow.completed', { output: { ok: true } }],
    ]);
    const snapshot = reduceExecutionEvents(createInitialSnapshot('r', 'w', 'v'), events);
    expect(snapshot.invocations?.A?.status).toBe('cancelled');
    expect(snapshot.invocations?.A?.error).toBe('Skipped before start');
    expect(snapshot.invocations?.B?.status).toBe('skipped');
    expect(snapshot.groups?.g?.status).toBe('succeeded');
  });

  it('mirrors single-agent invocation text, tools, input, and artifacts into snapshot.nodes without interleaving members', () => {
    const singleAgent = identity('solo', 'agent');
    const events = makeEvents([
      ['workflow.started', {}],
      ['invocation.started', { invocation: singleAgent, input: { prompt: 'hello' } }],
      ['node.output.delta', { invocationId: 'solo', partId: 'p1', delta: 'chunk-1 ' }],
      ['node.output.delta', { invocationId: 'solo', partId: 'p1', delta: 'chunk-2' }],
      [
        'node.tool.started',
        { invocationId: 'solo', partId: 'p2', callId: 'c1', toolName: 'search' },
      ],
      [
        'node.tool.completed',
        { invocationId: 'solo', partId: 'p2', callId: 'c1', summary: 'found 2' },
      ],
      ['invocation.completed', { invocationId: 'solo', output: { ok: 1 }, durationMs: 42 }],
    ]);
    const snap = reduceExecutionEvents(createInitialSnapshot('r', 'w', 'v'), events);
    const attempt = snap.nodes.agent_node?.attempts[0];
    expect(attempt?.input).toEqual({ prompt: 'hello' });
    expect(attempt?.streamingText).toBe('chunk-1 chunk-2');
    expect(attempt?.toolCalls).toHaveLength(1);
    expect(attempt?.toolCalls[0]).toMatchObject({
      callId: 'c1',
      toolName: 'search',
      status: 'completed',
      summary: 'found 2',
    });
  });

  it('materializes humanTasks and edgeTransitions and upcasts legacy transitions snapshots', () => {
    const events = makeEvents([
      ['workflow.started', {}],
      ['edge.traversed', { edgeId: 'e1', label: 'next' }],
      [
        'human.waiting',
        {
          taskId: 'ht_1',
          nodeLabel: '人工审批',
          prompt: '请确认',
          formSchema: [{ key: 'approved', type: 'boolean', required: true }],
          context: { batch: 'B1' },
        },
      ],
      ['human.resolved', { taskId: 'ht_1', response: { approved: true } }],
    ]);
    const snap = reduceExecutionEvents(createInitialSnapshot('r', 'w', 'v'), events);
    expect(snap.edgeTransitions).toHaveLength(1);
    expect(snap.edgeTransitions?.[0]).toMatchObject({ edgeId: 'e1', label: 'next', seq: 2 });
    expect(snap.humanTasks?.ht_1).toMatchObject({
      taskId: 'ht_1',
      nodeLabel: '人工审批',
      status: 'resolved',
      response: { approved: true },
    });
    expect(snap.transitions).toBeUndefined();

    // Upcast legacy snapshot containing raw transitions and missing lastSeq
    const legacySnapshot = {
      ...createInitialSnapshot('r', 'w', 'v'),
      edgeTransitions: undefined,
      humanTasks: undefined,
      invocations: {
        A: { ...a, status: 'succeeded', firstSeq: 5, parts: [] } as unknown as NonNullable<
          RunSnapshot['invocations']
        >[string],
      },
      transitions: [events[1]!, events[2]!, events[3]!],
    } as RunSnapshot;
    const upcasted = upcastRunSnapshot(legacySnapshot);
    expect(upcasted.invocations?.A?.lastSeq).toBe(5);
    expect(upcasted.edgeTransitions).toHaveLength(1);
    expect(upcasted.humanTasks?.ht_1?.status).toBe('resolved');
  });

  it('bounds preview text and large input summaries', () => {
    const longText = 'x'.repeat(3000);
    expect(truncatePreviewText(longText, 2048)?.length).toBe(2049);
    const bigInput = { instruction: 'a'.repeat(5000), nested: { arr: Array(200).fill('item') } };
    const summary = truncateInputSummary(bigInput, 1024);
    expect(summary).toBeDefined();
    expect(JSON.stringify(summary).length).toBeLessThan(2048);
  });
});
