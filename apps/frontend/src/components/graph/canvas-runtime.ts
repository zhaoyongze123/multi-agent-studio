import type { CanvasMode } from '../../stores/runtime-store';

export interface RuntimeOverrideData<T> {
  hasRuntimeOverride?: boolean;
  overrideRunId?: string | null;
  runtimeOverride?: T;
}

export interface ResolvedRuntime<T> {
  mode: CanvasMode;
  runtime: T | undefined;
  runId: string | null;
  usesOverride: boolean;
}

/**
 * 历史拓扑与实时运行状态隔离：
 * 传入 snapshotOverride 时，节点与连线必须统一使用同一 Run 的快照与只读 replay/design 模式，
 * 禁止回退读取全局 runtime store（可能属于另一个实时 Run）。
 */
export function resolveRuntime<T>(
  override: RuntimeOverrideData<T> | undefined,
  storeValue: T | undefined,
  storeRunId: string | null | undefined,
  storeMode: CanvasMode,
): ResolvedRuntime<T> {
  if (override?.hasRuntimeOverride) {
    const runId = override.overrideRunId ?? null;
    return {
      mode: runId ? 'replay' : 'design',
      runtime: override.runtimeOverride,
      runId,
      usesOverride: true,
    };
  }
  return {
    mode: storeMode,
    runtime: storeValue,
    runId: storeRunId ?? null,
    usesOverride: false,
  };
}
