import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  ExecutionEventSchema,
  reduceExecutionEvent,
  reduceExecutionEvents,
  type ExecutionEvent,
  type InvocationIdentity,
} from './index.js';

const identity = (id: string): InvocationIdentity => ({
  invocationId: id,
  nodeExecutionId: 'occurrence',
  nodeId: 'supervisor',
  attempt: 1,
  techAttempt: 1,
  agentId: 'same-agent',
  name: id,
  role: 'member',
  groupId: 'g',
});
const a = identity('A'),
  b = identity('B');
const makeEvents = (
  inputs: Array<[ExecutionEvent['type'], Record<string, unknown>]>,
): ExecutionEvent[] =>
  inputs.map(([type, payload], i) => ({
    eventId: String(i),
    runId: 'r',
    seq: i + 1,
    timestamp: '2026-12-18T00:00:00Z',
    nodeId: 'supervisor',
    attempt: 1,
    type,
    payload,
  }));
describe('invocation event protocol', () => {
  it('keeps ordered planned members, independent tool IDs and text, and immutable replay', () => {
    const events = makeEvents([
      ['group.started', { groupId: 'g', mode: 'parallel', members: [a, b] }],
      ['invocation.started', { invocation: b }],
      ['invocation.started', { invocation: a }],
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
    expect(snapshot.invocations?.B?.parts).toMatchObject([
      { kind: 'tool', tool: { status: 'failed' } },
    ]);
    expect(partial.invocations?.B?.parts).toMatchObject([
      { kind: 'tool', tool: { status: 'running' } },
    ]);
    expect(reduceExecutionEvent(snapshot, events.at(-1)!)).toBe(snapshot);
  });

  it('rejects malformed plans and scoped content', () => {
    const events = makeEvents([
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
    ]);
    expect(events.every((e) => !ExecutionEventSchema.safeParse(e).success)).toBe(true);
  });
});
