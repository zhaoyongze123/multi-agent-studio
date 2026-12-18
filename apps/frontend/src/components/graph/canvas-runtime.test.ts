import { describe, expect, it } from 'vitest';
import { resolveRuntime } from './canvas-runtime';

describe('resolveRuntime', () => {
  it('uses historical snapshot override for both nodes and edges instead of live store state', () => {
    const historicalEdge = { traversedCount: 1, active: false };
    const storeEdge = { traversedCount: 9, active: true };
    const resolved = resolveRuntime(
      {
        hasRuntimeOverride: true,
        overrideRunId: 'run_historical',
        runtimeOverride: historicalEdge,
      },
      storeEdge,
      'run_live',
      'live',
    );
    expect(resolved).toEqual({
      mode: 'replay',
      runtime: historicalEdge,
      runId: 'run_historical',
      usesOverride: true,
    });
  });

  it('falls back to store runtime when no override flag is provided', () => {
    const storeEdge = { traversedCount: 2, active: true };
    const resolved = resolveRuntime({}, storeEdge, 'run_live', 'live');
    expect(resolved).toEqual({
      mode: 'live',
      runtime: storeEdge,
      runId: 'run_live',
      usesOverride: false,
    });
  });

  it('does not leak live state while historical snapshot override is loading', () => {
    const resolved = resolveRuntime(
      {
        hasRuntimeOverride: true,
        overrideRunId: null,
        runtimeOverride: undefined,
      },
      { traversedCount: 5, active: true },
      'run_live',
      'live',
    );
    expect(resolved.mode).toBe('design');
    expect(resolved.runtime).toBeUndefined();
    expect(resolved.runId).toBeNull();
    expect(resolved.usesOverride).toBe(true);
  });
});
