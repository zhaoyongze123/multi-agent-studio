import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, reduceExecutionEvent } from './index.js';

describe('reduceExecutionEvent usage accumulation', () => {
  it('accumulates node.completed usage metrics into RunSnapshot.usage', () => {
    let snap = createInitialSnapshot('run_1', 'wf_1', 'ver_1');

    snap = reduceExecutionEvent(snap, {
      eventId: 'e1',
      runId: 'run_1',
      seq: 1,
      timestamp: '2026-12-21T12:00:00.000Z',
      nodeId: 'node_a',
      attempt: 1,
      type: 'node.started',
      payload: { nodeType: 'agent', nodeLabel: 'Agent A' },
    });

    snap = reduceExecutionEvent(snap, {
      eventId: 'e2',
      runId: 'run_1',
      seq: 2,
      timestamp: '2026-12-21T12:00:02.000Z',
      nodeId: 'node_a',
      attempt: 1,
      type: 'node.completed',
      payload: {
        output: { text: 'ok' },
        durationMs: 2000,
        usage: {
          inputTokens: 120,
          outputTokens: 80,
          totalTokens: 200,
          cachedTokens: 20,
          credits: 1.5,
          partial: false,
        },
      },
    });

    snap = reduceExecutionEvent(snap, {
      eventId: 'e3',
      runId: 'run_1',
      seq: 3,
      timestamp: '2026-12-21T12:00:03.000Z',
      nodeId: 'node_b',
      attempt: 1,
      type: 'node.started',
      payload: { nodeType: 'agent', nodeLabel: 'Agent B' },
    });

    snap = reduceExecutionEvent(snap, {
      eventId: 'e4',
      runId: 'run_1',
      seq: 4,
      timestamp: '2026-12-21T12:00:04.000Z',
      nodeId: 'node_b',
      attempt: 1,
      type: 'node.completed',
      payload: {
        output: { text: 'ok2' },
        durationMs: 1000,
        usage: {
          inputTokens: 300,
          outputTokens: 100,
          totalTokens: 400,
          cachedTokens: 0,
          credits: 2.5,
          partial: true,
        },
      },
    });

    expect(snap.usage).toEqual({
      inputTokens: 420,
      outputTokens: 180,
      totalTokens: 600,
      cachedTokens: 20,
      credits: 4,
      partial: true,
      invocationsWithUsage: 2,
    });
  });
});
