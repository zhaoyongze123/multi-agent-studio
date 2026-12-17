import { Plus, Trash2 } from 'lucide-react';
import type { WorkflowNode } from '@studio/workflow-dsl';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';

export type ConditionNodeConfig = Extract<WorkflowNode, { type: 'condition' }>['config'];

export interface ConditionEditorProps {
  config: ConditionNodeConfig;
  availableVariables: AvailableVariable[];
  onChange: (next: ConditionNodeConfig) => void;
}

/**
 * L3 ConditionEditor: 编辑条件分支列表、FEEL 表达式与默认分支。
 */
export function ConditionEditor({
  config,
  availableVariables,
  onChange,
}: ConditionEditorProps) {
  const handleAddBranch = () => {
    const id = `branch_${Date.now().toString(36).slice(-4)}`;
    onChange({
      ...config,
      branches: [
        ...config.branches,
        {
          id,
          label: `分支 ${config.branches.length + 1}`,
          condition: { kind: 'expr', lang: 'feel', expression: 'true' },
          priority: config.branches.length + 1,
        },
      ],
    });
  };

  const handleUpdateBranch = (
    branchId: string,
    patch: { label?: string; expression?: string },
  ) => {
    onChange({
      ...config,
      branches: config.branches.map((b) =>
        b.id === branchId
          ? {
              ...b,
              label: patch.label ?? b.label,
              condition:
                patch.expression !== undefined
                  ? { ...b.condition, expression: patch.expression }
                  : b.condition,
            }
          : b,
      ),
    });
  };

  const handleDeleteBranch = (branchId: string) => {
    if (config.branches.length <= 1) return;
    onChange({
      ...config,
      branches: config.branches.filter((b) => b.id !== branchId),
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--foreground)]">FEEL 条件分支配置</span>
        <Button type="button" variant="outline" size="sm" onClick={handleAddBranch}>
          <Plus className="h-3 w-3" /> 新增分支
        </Button>
      </div>

      {config.branches.map((b) => (
        <div
          key={b.id}
          className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <Input
              value={b.label}
              onChange={(e) => handleUpdateBranch(b.id, { label: e.target.value })}
              className="h-7 text-xs font-medium"
              placeholder="分支名称"
            />
            <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
              {b.id}
            </span>
            {config.branches.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleDeleteBranch(b.id)}
                aria-label={`删除分支 ${b.label}`}
              >
                <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Input
              value={b.condition.expression}
              onChange={(e) => handleUpdateBranch(b.id, { expression: e.target.value })}
              className="h-8 font-mono text-[11px]"
              placeholder="FEEL 表达式，如 node.output.passed = true"
            />
            <VariablePicker
              variables={availableVariables}
              triggerLabel="变量"
              onSelect={(token) =>
                handleUpdateBranch(b.id, {
                  expression: b.condition.expression
                    ? `${b.condition.expression} ${token}`
                    : token,
                })
              }
            />
          </div>
        </div>
      ))}

      <div className="rounded-lg border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
        默认兜底分支端口：<span className="font-mono">{config.defaultBranchId}</span>
      </div>
    </div>
  );
}
