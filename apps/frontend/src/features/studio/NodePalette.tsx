import { AlertTriangle, Bot, GitBranch, GitFork, Network, Repeat, Square, UserCheck, Workflow } from 'lucide-react';
import type { ValidationIssue } from '@studio/workflow-dsl';

export const NODE_PALETTE = [
  { type: 'agent', label: 'Agent 节点', icon: Bot },
  { type: 'supervisor', label: 'Supervisor 协同', icon: Network },
  { type: 'condition', label: '条件分支', icon: GitBranch },
  { type: 'parallel', label: '并行分支', icon: GitFork },
  { type: 'loop', label: '循环返工', icon: Repeat },
  { type: 'human', label: '人工介入', icon: UserCheck },
  { type: 'subflow', label: '子流程调用', icon: Workflow },
  { type: 'end', label: '结束节点', icon: Square },
] as const;

export type PaletteNodeType = (typeof NODE_PALETTE)[number]['type'];

export interface NodePaletteProps {
  issues: ValidationIssue[];
  onAddNode: (type: PaletteNodeType) => void;
  onSelectIssueNode: (nodeId: string) => void;
}

/**
 * Studio 左侧节点资源库与静态校验定位列表。
 */
export function NodePalette({ issues, onAddNode, onSelectIssueNode }: NodePaletteProps) {
  return (
    <aside className="flex h-full w-full flex-col bg-[var(--card)] p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
        节点资源库
      </div>
      <div className="mt-2 space-y-1.5">
        {NODE_PALETTE.map((item) => {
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

      {issues.length > 0 && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col space-y-1.5 border-t border-[var(--border)] pt-3">
          <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--warning)]">
            <AlertTriangle className="h-3.5 w-3.5" /> 静态校验问题 ({issues.length})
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
