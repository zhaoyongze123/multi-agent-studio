import React, { useState } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Bot, GitBranch, GitFork, Play, Plus, Repeat, Square, UserCheck } from 'lucide-react';
import type { WorkflowNode } from '@studio/workflow-dsl';
import type { NodeExecutionStatus, ResourceAvatarDto } from '@studio/contracts';
import type { PaletteNodeType } from '../../features/studio/NodePalette.tsx';
import type { CanvasNodeRuntimeVM } from '../../features/runtime/view-models.ts';
import { getSourcePorts } from '../../lib/dsl-utils.ts';
import { ResourceAvatar } from '../composite/ResourceAvatar.tsx';
import { StatusBadge } from '../composite/StatusBadge.tsx';
import { BorderTrail } from '@/components/ui/upstream/motion-primitives/border-trail';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover.tsx';

export type StudioFlowNodeData = {
  dslNode: WorkflowNode;
  agentAvatar?: ResourceAvatarDto | null;
  hasValidationError?: boolean;
  layoutDirection?: 'LR' | 'TB';
  compact?: boolean;
  runtimeVM: CanvasNodeRuntimeVM;
  onQuickAddNext?: (sourceNodeId: string, nextType: PaletteNodeType) => void;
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
  const { dslNode, runtimeVM } = data;
  const {
    mode,
    status,
    attemptCount,
    latestDurationMs,
    matchedBranchLabel,
    isFocused,
    hasOtherFocus,
  } = runtimeVM;

  const layoutDirection = data.layoutDirection ?? 'LR';
  const isCompact = data.compact ?? false;
  const isVertical = layoutDirection === 'TB';
  const [quickAddOpen, setQuickAddOpen] = useState(false);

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
      {status === 'running' && <BorderTrail size={64} />}
      {dslNode.type !== 'start' && (
        <Handle
          type="target"
          position={isVertical ? Position.Top : Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-slate-400"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
          {dslNode.type === 'agent' || dslNode.type === 'supervisor' ? (
            <ResourceAvatar
              avatar={data.agentAvatar}
              name={dslNode.label}
              fallbackIcon="sparkles"
              size="xs"
              data-testid={`workflow-node-avatar-${id}`}
            />
          ) : (
            renderTypeIcon(dslNode.type)
          )}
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
          {latestDurationMs !== undefined && <span>{(latestDurationMs / 1000).toFixed(2)}s</span>}
        </div>
      )}

      {dslNode.type !== 'end' && !sourcePorts && (
        <Handle
          type="source"
          position={isVertical ? Position.Bottom : Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-[var(--primary)]"
        />
      )}

      {mode === 'design' && dslNode.type !== 'end' && data.onQuickAddNext && !isCompact && (
        <Popover open={quickAddOpen} onOpenChange={setQuickAddOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-testid={`node-quick-add-${id}`}
              title="添加下一步节点"
              onClick={(e) => e.stopPropagation()}
              className="nodrag nopan absolute -right-7 top-1/2 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] shadow-sm transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary)] hover:text-white"
            >
              <Plus className="h-3 w-3" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="w-44 p-1.5"
            side="right"
            align="center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-2 py-1 text-[10px] font-semibold text-[var(--muted-foreground)]">
              添加下一步
            </div>
            {(
              [
                { type: 'agent', label: '智能体' },
                { type: 'condition', label: '条件分流' },
                { type: 'human', label: '人工审批' },
                { type: 'parallel', label: '并行执行' },
                { type: 'end', label: '结束' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.type}
                type="button"
                data-testid={`node-quick-add-${id}-${opt.type}`}
                onClick={() => {
                  setQuickAddOpen(false);
                  data.onQuickAddNext?.(id, opt.type);
                }}
                className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--accent)] hover:text-[var(--primary)]"
              >
                <Plus className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
});
