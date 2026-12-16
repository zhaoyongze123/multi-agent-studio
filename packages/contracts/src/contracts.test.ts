import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  reduceExecutionEvents,
  type ExecutionEvent,
} from './index.js';

describe('contracts reducer', () => {
  it('reduces events deterministically and deduplicates by seq', () => {
    const init = createInitialSnapshot('run_1', 'wf_1', 'ver_1');
    const events: ExecutionEvent[] = [
      {
        eventId: 'e1',
        runId: 'run_1',
        seq: 1,
        timestamp: '2026-12-16T10:00:00Z',
        type: 'workflow.started',
        payload: {},
      },
      {
        eventId: 'e2',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-16T10:00:01Z',
        nodeId: 'nd_dev',
        attempt: 1,
        type: 'node.started',
        payload: { sessionCode: 'sess_1' },
      },
      {
        eventId: 'e2_dup',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-16T10:00:01Z',
        nodeId: 'nd_dev',
        attempt: 1,
        type: 'node.failed',
        payload: {},
      },
      {
        eventId: 'e3',
        runId: 'run_1',
        seq: 3,
        timestamp: '2026-12-16T10:00:02Z',
        nodeId: 'nd_dev',
        attempt: 1,
        type: 'node.completed',
        payload: { output: { version: 1 }, durationMs: 1000 },
      },
    ];

    const snap = reduceExecutionEvents(init, events);
    expect(snap.status).toBe('running');
    expect(snap.appliedSeq).toBe(3);
    expect(snap.nodes.nd_dev?.status).toBe('succeeded');
    expect(snap.nodes.nd_dev?.attempts[0]?.output).toEqual({ version: 1 });
  });
});
