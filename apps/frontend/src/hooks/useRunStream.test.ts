import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, type ExecutionEvent } from '@studio/contracts';
import { catchUpSnapshotWithEvents, mergeExecutionEvents } from './useRunStream';

describe('catchUpSnapshotWithEvents', () => {
  it('folds events with seq > snapshot.appliedSeq into snapshot before opening SSE', () => {
    const base = createInitialSnapshot('run_1', 'wf_1', 'ver_1');
    const events: ExecutionEvent[] = [
      {
        eventId: 'e1',
        runId: 'run_1',
        seq: 1,
        timestamp: '2026-12-17T00:00:01.000Z',
        type: 'workflow.started',
        payload: {},
      },
      {
        eventId: 'e2',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-17T00:00:02.000Z',
        nodeId: 'nd_1',
        attempt: 1,
        type: 'node.started',
        payload: {},
      },
      {
        eventId: 'e3',
        runId: 'run_1',
        seq: 3,
        timestamp: '2026-12-17T00:00:03.000Z',
        nodeId: 'nd_1',
        attempt: 1,
        type: 'node.completed',
        payload: { output: { ok: true } },
      },
    ];

    const caughtUp = catchUpSnapshotWithEvents(base, events);
    expect(caughtUp?.appliedSeq).toBe(3);
    expect(caughtUp?.status).toBe('running');
    expect(caughtUp?.nodes.nd_1?.status).toBe('succeeded');
    expect(caughtUp?.nodes.nd_1?.attempts[0]?.output).toEqual({ ok: true });
    // Missing event 2 must not advance the cursor to event 3.
    const partial = catchUpSnapshotWithEvents(base, [events[0]!, events[2]!]);
    expect(partial?.appliedSeq).toBe(1);
    const repaired = mergeExecutionEvents([events[0]!, events[2]!], [events[1]!, events[2]!]);
    expect(repaired.map((event) => event.seq)).toEqual([1, 2, 3]);
    expect(catchUpSnapshotWithEvents(partial, repaired)).toEqual(caughtUp);
  });
});
