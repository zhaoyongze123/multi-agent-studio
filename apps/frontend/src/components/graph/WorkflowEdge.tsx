import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { useRuntimeStore } from '../../stores/runtime-store.ts';

export type StudioFlowEdgeData = {
  label?: string;
  isRework?: boolean;
};

export type StudioFlowEdge = Edge<StudioFlowEdgeData, 'studioEdge'>;

function computeReworkBypassPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  sourcePosition: Position,
): [string, number, number] {
  const isVertical = sourcePosition === Position.Bottom || sourcePosition === Position.Top;
  if (isVertical) {
    const laneX = Math.max(sourceX, targetX) + 180;
    const outY = sourceY + 18;
    const inY = targetY - 18;
    const path = `M ${sourceX} ${sourceY} L ${sourceX} ${outY} L ${laneX} ${outY} L ${laneX} ${inY} L ${targetX} ${inY} L ${targetX} ${targetY}`;
    return [path, laneX, (outY + inY) / 2];
  }
  const laneY = Math.min(sourceY, targetY) - 72;
  const outX = sourceX + 22;
  const inX = targetX - 22;
  const path = `M ${sourceX} ${sourceY} L ${outX} ${sourceY} L ${outX} ${laneY} L ${inX} ${laneY} L ${inX} ${targetY} L ${targetX} ${targetY}`;
  return [path, (outX + inX) / 2, laneY];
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
  const mode = useRuntimeStore((s) => s.mode);
  const edgeState = useRuntimeStore((s) => s.snapshot?.edges[id]);

  const [edgePath, labelX, labelY] = data?.isRework
    ? computeReworkBypassPath(sourceX, sourceY, targetX, targetY, sourcePosition)
    : getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        borderRadius: 12,
      });

  const isTraversed = mode !== 'design' && (edgeState?.traversedCount ?? 0) > 0;
  const strokeColor = data?.isRework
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
        className={isTraversed && mode === 'live' ? 'edge-flowing' : ''}
        style={{
          stroke: strokeColor,
          strokeWidth: isTraversed ? 2.2 : 1.5,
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
