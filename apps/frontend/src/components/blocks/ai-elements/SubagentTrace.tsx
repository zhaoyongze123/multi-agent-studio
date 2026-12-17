import { useState } from 'react';
import { Bot, ChevronDown, ChevronRight, UserCheck } from 'lucide-react';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { cn } from '@/lib/utils';

export interface SubagentTraceStep {
  nodeId: string;
  label: string;
  type: string;
  status: string;
  summary?: string;
}

/**
 * AI Elements SubagentTrace: 紧凑可折叠的多 Agent 协作轨迹摘要，点击任一步骤可双向定位右侧工作区节点标签。
 */
export function SubagentTrace({
  steps,
  selectedNodeId,
  onSelectNode,
  defaultExpanded = true,
}: {
  steps: SubagentTraceStep[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (steps.length === 0) return null;

  const doneCount = steps.filter((s) => s.status === 'succeeded').length;

  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--muted)]/30 px-3 py-2 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full items-center justify-between gap-2 text-left text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      >
        <span className="flex items-center gap-1.5 font-medium">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          智能体协作过程（{doneCount}/{steps.length}）
        </span>
      </button>

      {expanded && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {steps.map((step) => {
            const isSelected = selectedNodeId === step.nodeId;
            return (
              <button
                key={step.nodeId}
                type="button"
                data-testid={`report-node-${step.nodeId}`}
                onClick={() => onSelectNode(step.nodeId)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-left transition-colors',
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--accent)] text-[var(--foreground)]'
                    : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:border-[var(--primary)]/60',
                )}
              >
                {step.type === 'human' ? (
                  <UserCheck className="h-3 w-3 shrink-0 text-[var(--muted-foreground)]" />
                ) : (
                  <Bot className="h-3 w-3 shrink-0 text-[var(--primary)]" />
                )}
                <span className="font-medium">{step.label}</span>
                <StatusBadge status={step.status} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
