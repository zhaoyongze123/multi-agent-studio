import React from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Bot, GitBranch, GitFork, Play, Repeat, Square, UserCheck } from 'lucide-react';
import type { WorkflowNode } from '@studio/workflow-dsl';
import type { NodeExecutionStatus, RunSnapshot } from '@studio/contracts';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { resolveRuntime } from './canvas-runtime.ts';
import { getSourcePorts } from '../../lib/dsl-utils.ts';
import { StatusBadge } from '../composite/StatusBadge.tsx';

export type StudioFlowNodeData = {
  dslNode: WorkflowNode;
  hasValidationError?: boolean;
  layoutDirection?: 'LR' | 'TB';
  compact?: boolean;
  hasRuntimeOverride?: boolean;
  overrideRunId?: string | null;
  runtimeOverride?: RunSnapshot['nodes'][string];
};

export type StudioFlowNode = Node<StudioFlowNodeData, 'studioNode'>;

const STATUS_STYLES: Record<NodeExecutionStatus, string> = {
  pending: 'border-[var(--border)] bg-[var(--card)]',
  queued: 'border-sky-300 bg-sky-50/40 dark:border-sky-800 dark:bg-sky-950/20',
  running:
    'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/30 dark:border-blue-400 dark:bg-blue-950/30',
  retrying: 'border-amber-500 bg-amber-50/50 dark:border-amber-500 dark:bg-amber-950/30',
  waiting_human:
    'border-orange-500 bg-orange-50/70 ring-2 ring-orange-500/30 dark:border-orange-400 dark:bg-orange-950/30',
  succeeded: 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-600 dark:bg-emerald-950/20',
  failed: 'border-rose-500 bg-rose-50/50 dark:border-rose-500 dark:bg-rose-950/30',
  skipped: 'border-dashed border-[var(--border)] opacity-55',
  cancelled: 'border-slate-400 opacity-70',
};

function renderTypeIcon(type: WorkflowNode['type']) {
  switch (type) {
    case 'start':
      return <Play className="h-3.5 w-3.5 text-emerald-600" />;
    case 'end':
      return <Square className="h-3.5 w-3.5 text-slate-600" />;
    case 'agent':
      return <Bot className="h-3.5 w-3.5 text-blue-600" />;
    case 'supervisor':
      return <Bot className="h-3.5 w-3.5 text-indigo-600" />;
    case 'condition':
      return <GitBranch className="h-3.5 w-3.5 text-violet-600" />;
    case 'parallel':
      return <GitFork className="h-3.5 w-3.5 text-cyan-600" />;
    case 'loop':
      return <Repeat className="h-3.5 w-3.5 text-amber-600" />;
    case 'human':
      return <UserCheck className="h-3.5 w-3.5 text-orange-600" />;
    case 'subflow':
      return <GitFork className="h-3.5 w-3.5 text-teal-600" />;
  }
}

export const WorkflowNodeCard = React.memo(function WorkflowNodeCard({
  id,
  data,
  selected,
}: NodeProps<StudioFlowNode>) {
  const storeMode = useRuntimeStore((s) => s.mode);
  const storeRuntime = useRuntimeStore((s) => s.snapshot?.nodes[id]);
  const storeSnapshotRunId = useRuntimeStore((s) => s.snapshot?.runId);
  const focus = useRuntimeStore((s) => s.focus);
  const {
    mode,
    runtime,
    runId: snapshotRunId,
  } = resolveRuntime(data, storeRuntime, storeSnapshotRunId, storeMode);
  const dslNode = data.dslNode;

  const isFocused = Boolean(
    mode !== 'design' &&
    focus &&
    snapshotRunId &&
    focus.runId === snapshotRunId &&
    ((focus.target.kind === 'node' && focus.target.id === id) ||
      (focus.target.kind === 'activity' && focus.target.nodeId === id)),
  );
  const hasOtherFocus = Boolean(
    mode !== 'design' && focus && snapshotRunId && focus.runId === snapshotRunId && !isFocused,
  );

  const status: NodeExecutionStatus =
    mode === 'design' ? 'pending' : (runtime?.status ?? 'pending');
  const latestAttempt = runtime?.attempts[runtime.attempts.length - 1];
  const attemptCount = runtime?.attempts.length ?? 0;
  const matchedBranch =
    dslNode.type === 'condition' && mode !== 'design'
      ? latestAttempt?.output?.matchedBranch
      : undefined;
  const matchedBranchLabel =
    typeof matchedBranch === 'string'
      ? ((dslNode.type === 'condition'
          ? dslNode.config.branches.find((branch) => branch.id === matchedBranch)?.label
          : undefined) ?? matchedBranch)
      : null;

  const layoutDirection = data.layoutDirection ?? 'LR';
  const isCompact = data.compact ?? false;
  const isVertical = layoutDirection === 'TB';

  // 条件节点默认分支可能已在 branches 中，也可能独立存在；统一端口列表避免重复 key/Handle。
  const sourcePorts =
    dslNode.type === 'condition' || dslNode.type === 'parallel' ? getSourcePorts(dslNode) : null;

  return (
    <div
      data-testid={`workflow-node-${id}`}
      data-layout-direction={layoutDirection}
      data-focused={isFocused ? 'true' : 'false'}
      className={`relative rounded-xl border shadow-sm transition-all ${
        isCompact ? 'w-[196px] px-3 py-2' : 'min-w-[210px] max-w-[240px] px-3.5 py-2.5'
      } ${STATUS_STYLES[status]} ${
        isFocused || selected ? 'ring-2 ring-[var(--primary)] shadow-md' : ''
      } ${hasOtherFocus ? 'opacity-60' : ''} ${
        data.hasValidationError && mode === 'design'
          ? 'border-rose-500 ring-2 ring-rose-500/30'
          : ''
      }`}
    >
      {dslNode.type !== 'start' && (
        <Handle
          type="target"
          position={isVertical ? Position.Top : Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-slate-400"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
          {renderTypeIcon(dslNode.type)}
          {!isCompact && <span>{dslNode.type}</span>}
        </div>
        {mode !== 'design' && status !== 'pending' && <StatusBadge status={status} />}
      </div>

      <div className="mt-1 truncate text-sm font-semibold text-[var(--card-foreground)]">
        {dslNode.label}
      </div>

      {dslNode.type === 'agent' && !isCompact && (
        <div className="mt-1 truncate text-xs text-[var(--muted-foreground)]">
          {dslNode.config.agentRef.workbenchAgentId || '未绑定 Agent'}
        </div>
      )}

      {matchedBranchLabel && (
        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[var(--muted-foreground)]">
          <span>命中分支</span>
          <span className="truncate rounded bg-[var(--muted)] px-1.5 py-0.5 text-[var(--foreground)]">
            {matchedBranchLabel}
          </span>
        </div>
      )}

      {sourcePorts &&
        (isVertical ? (
          <>
            <div className="mt-2 flex items-center justify-around gap-1.5 border-t border-[var(--border)] pt-1.5">
              {sourcePorts.map((port) => (
                <div
                  key={port.id}
                  className="flex flex-1 items-center justify-center rounded bg-[var(--muted)]/60 px-1.5 py-0.5 text-[10px] text-[var(--muted-foreground)]"
                >
                  <span className="truncate">{port.label}</span>
                </div>
              ))}
            </div>
            {sourcePorts.map((port, idx) => (
              <Handle
                key={port.id}
                id={port.id}
                type="source"
                position={Position.Bottom}
                style={{ left: `${((idx + 0.5) / sourcePorts.length) * 100}%` }}
                className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-[var(--primary)]"
              />
            ))}
          </>
        ) : (
          <>
            <div className="mt-2 space-y-1 border-t border-[var(--border)] pt-1.5">
              {sourcePorts.map((port) => (
                <div
                  key={port.id}
                  className="flex items-center justify-end pr-2 text-[10px] text-[var(--muted-foreground)]"
                >
                  <span className="truncate">{port.label}</span>
                </div>
              ))}
            </div>
            {sourcePorts.map((port, idx) => (
              <Handle
                key={port.id}
                id={port.id}
                type="source"
                position={Position.Right}
                style={{ top: `${((idx + 0.5) / sourcePorts.length) * 100}%` }}
                className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-[var(--primary)]"
              />
            ))}
          </>
        ))}

      {mode !== 'design' && attemptCount > 0 && (
        <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-1.5 text-[11px] text-[var(--muted-foreground)]">
          <span>执行 {attemptCount} 次</span>
          {latestAttempt?.durationMs !== undefined && (
            <span>{(latestAttempt.durationMs / 1000).toFixed(2)}s</span>
          )}
        </div>
      )}

      {dslNode.type !== 'end' && !sourcePorts && (
        <Handle
          type="source"
          position={isVertical ? Position.Bottom : Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-[var(--primary)]"
        />
      )}
    </div>
  );
});
