import React from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import {
  Bot,
  CheckCircle2,
  Clock,
  GitBranch,
  GitFork,
  Loader2,
  Play,
  Repeat,
  Square,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { WorkflowNode } from '@studio/workflow-dsl';
import type { NodeExecutionStatus } from '@studio/contracts';
import { useRuntimeStore } from '../../stores/runtime-store.ts';

export type StudioFlowNodeData = {
  dslNode: WorkflowNode;
  hasValidationError?: boolean;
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

function renderStatusBadge(status: NodeExecutionStatus) {
  switch (status) {
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
          <Loader2 className="h-2.5 w-2.5 animate-spin" /> 执行中
        </span>
      );
    case 'succeeded':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
          <CheckCircle2 className="h-2.5 w-2.5" /> 完成
        </span>
      );
    case 'waiting_human':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-medium text-orange-700 dark:bg-orange-900/50 dark:text-orange-300">
          <Clock className="h-2.5 w-2.5" /> 待人工
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-700 dark:bg-rose-900/50 dark:text-rose-300">
          <XCircle className="h-2.5 w-2.5" /> 失败
        </span>
      );
    case 'queued':
      return (
        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-medium text-sky-700">
          排队
        </span>
      );
    default:
      return null;
  }
}

export const WorkflowNodeCard = React.memo(function WorkflowNodeCard({
  id,
  data,
  selected,
}: NodeProps<StudioFlowNode>) {
  const mode = useRuntimeStore((s) => s.mode);
  const runtime = useRuntimeStore((s) => s.snapshot?.nodes[id]);
  const dslNode = data.dslNode;

  const status: NodeExecutionStatus = mode === 'design' ? 'pending' : (runtime?.status ?? 'pending');
  const latestAttempt = runtime?.attempts[runtime.attempts.length - 1];
  const attemptCount = runtime?.attempts.length ?? 0;

  return (
    <div
      data-testid={`workflow-node-${id}`}
      className={`min-w-[210px] max-w-[240px] rounded-xl border px-3.5 py-2.5 shadow-sm transition-all ${
        STATUS_STYLES[status]
      } ${selected ? 'ring-2 ring-[var(--primary)]' : ''} ${
        data.hasValidationError && mode === 'design' ? 'border-rose-500 ring-2 ring-rose-500/30' : ''
      }`}
    >
      {dslNode.type !== 'start' && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-slate-400"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
          {renderTypeIcon(dslNode.type)}
          <span>{dslNode.type}</span>
        </div>
        {mode !== 'design' && renderStatusBadge(status)}
      </div>

      <div className="mt-1 truncate text-sm font-semibold text-[var(--card-foreground)]">
        {dslNode.label}
      </div>

      {dslNode.type === 'agent' && (
        <div className="mt-1 truncate text-xs text-[var(--muted-foreground)]">
          {dslNode.config.agentRef.workbenchAgentId}
        </div>
      )}

      {mode !== 'design' && attemptCount > 0 && (
        <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-1.5 text-[11px] text-[var(--muted-foreground)]">
          <span>执行 {attemptCount} 次</span>
          {latestAttempt?.durationMs !== undefined && (
            <span>{(latestAttempt.durationMs / 1000).toFixed(2)}s</span>
          )}
        </div>
      )}

      {dslNode.type !== 'end' && (
        <Handle
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-[var(--card)] !bg-[var(--primary)]"
        />
      )}
    </div>
  );
});
