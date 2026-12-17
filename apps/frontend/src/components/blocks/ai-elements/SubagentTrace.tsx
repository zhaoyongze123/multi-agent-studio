import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, ChevronDown, ChevronRight, Loader2, UserCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SubagentTraceStep {
  nodeId: string;
  label: string;
  type: string;
  status: string;
  summary?: string;
}

/**
 * AI Elements SubagentTrace: 轻量可折叠的智能体协作过程（已完成默认收起，仅展示实际参与执行的节点）。
 */
export function SubagentTrace({
  steps,
  runStatus,
  selectedNodeId,
  onSelectNode,
}: {
  steps: SubagentTraceStep[];
  runStatus?: string;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}) {
  const isCompleted = runStatus === 'completed';
  const [expanded, setExpanded] = useState(!isCompleted);

  useEffect(() => {
    if (isCompleted) {
      setExpanded(false);
    }
  }, [isCompleted]);

  if (steps.length === 0) return null;

  const doneCount = steps.filter((s) => s.status === 'succeeded').length;
  const headerLabel = isCompleted
    ? `已完成 ${steps.length} 个智能体协作步骤`
    : `正在协同处理（${doneCount}/${steps.length}）`;

  return (
    <div className="text-xs">
      <button
        type="button"
        data-testid="subagent-trace-toggle"
        onClick={() => setExpanded((e) => !e)}
        className="inline-flex items-center gap-1.5 rounded-md py-1 text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        <span>{headerLabel}</span>
      </button>

      {expanded && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {steps.map((step) => {
            const isSelected = selectedNodeId === step.nodeId;
            return (
              <button
                key={step.nodeId}
                type="button"
                data-testid={`report-node-${step.nodeId}`}
                onClick={() => onSelectNode(step.nodeId)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-left transition-colors',
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--accent)] text-[var(--foreground)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--primary)]/50',
                )}
              >
                {step.status === 'running' ? (
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--primary)]" />
                ) : step.status === 'succeeded' ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--primary)]" />
                ) : step.type === 'human' ? (
                  <UserCheck className="h-3 w-3 shrink-0 text-[var(--muted-foreground)]" />
                ) : (
                  <Bot className="h-3 w-3 shrink-0 text-[var(--muted-foreground)]" />
                )}
                <span>{step.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
