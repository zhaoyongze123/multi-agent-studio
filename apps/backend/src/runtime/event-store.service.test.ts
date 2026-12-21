import { describe, expect, it } from 'vitest';
import {
  DELTA_CHECKPOINT_INTERVAL,
  shouldPersistSnapshotCheckpoint,
} from './event-store.service.js';

describe('EventStoreService snapshot checkpoint policy', () => {
  it('skips snapshot writes for frequent node.output.delta events until interval boundary', () => {
    expect(shouldPersistSnapshotCheckpoint('node.output.delta', 2, 1, false)).toBe(false);
    expect(
      shouldPersistSnapshotCheckpoint('node.output.delta', DELTA_CHECKPOINT_INTERVAL, 1, false),
    ).toBe(false);
    expect(
      shouldPersistSnapshotCheckpoint('node.output.delta', DELTA_CHECKPOINT_INTERVAL + 1, 1, false),
    ).toBe(true);
  });

  it('always persists checkpoints for lifecycle, invocation, human, edge, and artifact events', () => {
    for (const type of [
      'workflow.started',
      'workflow.completed',
      'invocation.started',
      'invocation.completed',
      'invocation.failed',
      'invocation.cancelled',
      'group.started',
      'group.completed',
      'node.started',
      'node.completed',
      'human.waiting',
      'human.resolved',
      'edge.traversed',
      'artifact.created',
    ] as const) {
      expect(shouldPersistSnapshotCheckpoint(type, 2, 1, false)).toBe(true);
    }
    expect(shouldPersistSnapshotCheckpoint('node.output.delta', 2, 1, true)).toBe(true);
  });
});
