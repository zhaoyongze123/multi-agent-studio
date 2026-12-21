import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  reduceExecutionEvents,
  upcastExecutionEvent,
  type ExecutionEvent,
} from '@studio/contracts';
import {
  catchUpSnapshotWithEvents,
  mergeExecutionEvents,
  selectRunHumanTasks,
} from './useRunStream';

describe('catchUpSnapshotWithEvents', () => {
  it('folds events with seq > snapshot.appliedSeq into snapshot before opening SSE', () => {
    const base = createInitialSnapshot('run_1', 'wf_1', 'ver_1');
    const events: ExecutionEvent[] = [
      upcastExecutionEvent({
        eventId: 'e1',
        runId: 'run_1',
        seq: 1,
        timestamp: '2026-12-17T00:00:01.000Z',
        type: 'workflow.started',
        payload: {},
      }),
      upcastExecutionEvent({
        eventId: 'e2',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-17T00:00:02.000Z',
        nodeId: 'nd_1',
        attempt: 1,
        type: 'node.started',
        payload: {},
      }),
      upcastExecutionEvent({
        eventId: 'e3',
        runId: 'run_1',
        seq: 3,
        timestamp: '2026-12-17T00:00:03.000Z',
        nodeId: 'nd_1',
        attempt: 1,
        type: 'node.completed',
        payload: { output: { ok: true } },
      }),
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

  it('extracts materialized humanTasks directly from RunSnapshot without polling', () => {
    const events: ExecutionEvent[] = [
      upcastExecutionEvent({
        eventId: 'h1',
        runId: 'run_h',
        seq: 1,
        timestamp: '2026-12-18T00:00:01.000Z',
        nodeId: 'nd_human',
        attempt: 1,
        type: 'human.waiting',
        payload: {
          taskId: 'task_1',
          nodeLabel: '复核确认',
          prompt: '请确认是否放行',
          formSchema: [],
          context: { diff: '0.5%' },
        },
      }),
    ];
    const snap = reduceExecutionEvents(createInitialSnapshot('run_h', 'wf_1', 'ver_1'), events);
    const tasks = selectRunHumanTasks(snap);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      taskId: 'task_1',
      nodeId: 'nd_human',
      nodeLabel: '复核确认',
      status: 'pending',
    });
  });
});
