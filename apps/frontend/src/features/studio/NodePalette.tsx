import { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GitFork,
  Network,
  Repeat,
  Square,
  UserCheck,
  Workflow,
} from 'lucide-react';
import type { ValidationIssue } from '@studio/workflow-dsl';

export const NODE_PALETTE = [
  { type: 'agent', label: '智能体', icon: Bot, group: 'common' },
  { type: 'condition', label: '条件分流', icon: GitBranch, group: 'common' },
  { type: 'human', label: '人工审批', icon: UserCheck, group: 'common' },
  { type: 'end', label: '结束', icon: Square, group: 'common' },
  { type: 'supervisor', label: '多智能体主管', icon: Network, group: 'advanced' },
  { type: 'parallel', label: '并行执行', icon: GitFork, group: 'advanced' },
  { type: 'loop', label: '循环处理', icon: Repeat, group: 'advanced' },
  { type: 'subflow', label: '调用子流程', icon: Workflow, group: 'advanced' },
] as const;

export type PaletteNodeType = (typeof NODE_PALETTE)[number]['type'];

export interface NodePaletteProps {
  issues: ValidationIssue[];
  onAddNode: (type: PaletteNodeType) => void;
  onSelectIssueNode: (nodeId: string) => void;
}

/**
 * Studio 左侧节点资源库：分为「常用节点」与默认可折叠的「高级编排」。
 */
export function NodePalette({ issues, onAddNode, onSelectIssueNode }: NodePaletteProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const commonItems = NODE_PALETTE.filter((item) => item.group === 'common');
  const advancedItems = NODE_PALETTE.filter((item) => item.group === 'advanced');

  return (
    <aside className="flex h-full w-full flex-col bg-[var(--card)] p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
        常用节点
      </div>
      <div className="mt-2 space-y-1.5">
        {commonItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.type}
              type="button"
              data-testid={`palette-add-${item.type}`}
              onClick={() => onAddNode(item.type)}
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--accent)] hover:text-[var(--primary)]"
            >
              <Icon className="h-3.5 w-3.5" />
              <span>+ {item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 border-t border-[var(--border)] pt-2.5">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          data-testid="palette-advanced-toggle"
          className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          <span>高级编排</span>
          {advancedOpen ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
        {advancedOpen && (
          <div className="mt-2 space-y-1.5">
            {advancedItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.type}
                  type="button"
                  data-testid={`palette-add-${item.type}`}
                  onClick={() => onAddNode(item.type)}
                  className="flex w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--accent)] hover:text-[var(--primary)]"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>+ {item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {issues.length > 0 && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col space-y-1.5 border-t border-[var(--border)] pt-3">
          <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--warning)]">
            <AlertTriangle className="h-3.5 w-3.5" /> 待完善提醒 ({issues.length})
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto text-[11px]">
            {issues.map((iss, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => iss.nodeId && onSelectIssueNode(iss.nodeId)}
                className="block w-full rounded border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-1.5 text-left text-[var(--foreground)] hover:bg-[var(--warning)]/20"
              >
                {iss.message}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
