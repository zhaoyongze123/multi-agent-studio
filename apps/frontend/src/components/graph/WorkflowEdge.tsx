import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { RunSnapshot } from '@studio/contracts';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { resolveRuntime } from './canvas-runtime.ts';

export type StudioFlowEdgeData = {
  label?: string;
  isRework?: boolean;
  elkPoints?: Array<{ x: number; y: number }>;
  labelPosition?: { x: number; y: number };
  hasRuntimeOverride?: boolean;
  overrideRunId?: string | null;
  runtimeOverride?: RunSnapshot['edges'][string];
};

export type StudioFlowEdge = Edge<StudioFlowEdgeData, 'studioEdge'>;

function buildRoundedOrthogonalPath(
  points: Array<{ x: number; y: number }>,
  radius = 10,
): [string, number, number] {
  if (points.length < 2) return ['', 0, 0];
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 === 0 || len2 === 0) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const p1x = curr.x - (dx1 / len1) * r;
    const p1y = curr.y - (dy1 / len1) * r;
    const p2x = curr.x + (dx2 / len2) * r;
    const p2y = curr.y + (dy2 / len2) * r;
    d += ` L ${p1x} ${p1y} Q ${curr.x} ${curr.y} ${p2x} ${p2y}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x} ${last.y}`;
  const mid = points[Math.floor(points.length / 2)]!;
  return [d, mid.x, mid.y];
}

export const WorkflowEdge = React.memo(function WorkflowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<StudioFlowEdge>) {
  const storeMode = useRuntimeStore((s) => s.mode);
  const storeEdgeState = useRuntimeStore((s) => s.snapshot?.edges[id]);
  const storeSnapshotRunId = useRuntimeStore((s) => s.snapshot?.runId);
  const focus = useRuntimeStore((s) => s.focus);
  const {
    mode,
    runtime: edgeState,
    runId: snapshotRunId,
  } = resolveRuntime(data, storeEdgeState, storeSnapshotRunId, storeMode);

  const [edgePath, computedLabelX, computedLabelY] =
    data?.elkPoints && data.elkPoints.length >= 2
      ? buildRoundedOrthogonalPath(data.elkPoints)
      : getSmoothStepPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
          borderRadius: 12,
        });
  const labelX =
    data?.elkPoints && data.elkPoints.length >= 2 && data.labelPosition
      ? data.labelPosition.x
      : computedLabelX;
  const labelY =
    data?.elkPoints && data.elkPoints.length >= 2 && data.labelPosition
      ? data.labelPosition.y
      : computedLabelY;

  const isTraversed = mode !== 'design' && (edgeState?.traversedCount ?? 0) > 0;
  const isActive = mode === 'live' && Boolean(edgeState?.active);
  const isFocused = Boolean(
    mode !== 'design' &&
    focus &&
    snapshotRunId &&
    focus.runId === snapshotRunId &&
    focus.target.kind === 'edge' &&
    focus.target.id === id,
  );
  const strokeColor = isFocused
    ? 'var(--primary)'
    : data?.isRework
      ? isTraversed
        ? 'var(--edge-rework)'
        : 'var(--edge-idle-rework)'
      : isTraversed
        ? 'var(--edge-active)'
        : 'var(--edge-default)';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        className={isActive ? 'edge-flowing' : ''}
        style={{
          stroke: strokeColor,
          strokeWidth: isFocused ? 2.8 : isTraversed ? 2.2 : 1.5,
        }}
      />
      {(data?.label || (isTraversed && (edgeState?.traversedCount ?? 0) > 1)) && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'none',
            }}
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium shadow-xs ${
              data?.isRework
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
                : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]'
            }`}
          >
            {data?.label ?? ''}
            {isTraversed && (edgeState?.traversedCount ?? 0) > 1
              ? ` ×${edgeState?.traversedCount}`
              : ''}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
