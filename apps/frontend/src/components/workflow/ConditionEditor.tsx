import { useState } from 'react';
import { Code2, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { WorkflowNode } from '@studio/workflow-dsl';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';

export type ConditionNodeConfig = Extract<WorkflowNode, { type: 'condition' }>['config'];

export interface ConditionEditorProps {
  config: ConditionNodeConfig;
  availableVariables: AvailableVariable[];
  onChange: (next: ConditionNodeConfig) => void;
}

type VisualOp = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains';

const VISUAL_OPS: Array<{ value: VisualOp; label: string }> = [
  { value: '=', label: '等于' },
  { value: '!=', label: '不等于' },
  { value: '>', label: '大于' },
  { value: '>=', label: '大于等于' },
  { value: '<', label: '小于' },
  { value: '<=', label: '小于等于' },
  { value: 'contains', label: '包含' },
];

function parseSimpleFeel(expr: string): { variable: string; op: VisualOp; value: string } | null {
  const trimmed = expr.trim();
  if (!trimmed || trimmed === 'true' || trimmed === 'false') {
    return { variable: '', op: '=', value: trimmed || 'true' };
  }
  const containsMatch = /^contains\s*\(\s*([a-zA-Z0-9_.]+)\s*,\s*"([^"]*)"\s*\)$/.exec(trimmed);
  if (containsMatch) {
    return { variable: containsMatch[1]!, op: 'contains', value: containsMatch[2]! };
  }
  const cmpMatch = /^([a-zA-Z0-9_.]+)\s*(=|!=|>=|<=|>|<)\s*(.+)$/.exec(trimmed);
  if (!cmpMatch) return null;
  let val = cmpMatch[3]!.trim();
  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    val = val.slice(1, -1);
  }
  return {
    variable: cmpMatch[1]!,
    op: cmpMatch[2]! as VisualOp,
    value: val,
  };
}

function buildFeelExpression(variable: string, op: VisualOp, rawValue: string): string {
  const v = variable.trim();
  if (!v) return 'true';
  const trimmedVal = rawValue.trim();
  if (op === 'contains') {
    const escaped = trimmedVal.replace(/"/g, '\\"');
    return `contains(${v}, "${escaped}")`;
  }
  const isLiteralBoolOrNum =
    trimmedVal === 'true' ||
    trimmedVal === 'false' ||
    (trimmedVal.length > 0 && /^-?\d+(\.\d+)?$/.test(trimmedVal));
  const formattedVal = isLiteralBoolOrNum
    ? trimmedVal
    : `"${trimmedVal.replace(/"/g, '\\"')}"`;
  return `${v} ${op} ${formattedVal}`;
}

/**
 * L3 ConditionEditor: 默认自然语言可视化条件构造器，支持按需切换高级公式模式。
 */
export function ConditionEditor({
  config,
  availableVariables,
  onChange,
}: ConditionEditorProps) {
  const [rawModeIds, setRawModeIds] = useState<Record<string, boolean>>({});
  const hasAnyRaw = Object.values(rawModeIds).some(Boolean);

  const handleAddBranch = () => {
    const id = `branch_${Date.now().toString(36).slice(-4)}`;
    onChange({
      ...config,
      branches: [
        ...config.branches,
        {
          id,
          label: `条件分支 ${config.branches.length + 1}`,
          condition: { kind: 'expr', lang: 'feel', expression: 'true' },
          priority: config.branches.length + 1,
        },
      ],
    });
  };

  const handleUpdateBranch = (
    branchId: string,
    patch: { label?: string; expression?: string; priority?: number },
  ) => {
    onChange({
      ...config,
      branches: config.branches.map((b) =>
        b.id === branchId
          ? {
              ...b,
              label: patch.label ?? b.label,
              priority: patch.priority ?? b.priority,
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
    <div className="space-y-2.5" data-testid="condition-editor">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--foreground)]">分流条件设置</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddBranch}
          data-testid="condition-add-branch"
        >
          <Plus className="h-3 w-3" /> 添加条件
        </Button>
      </div>

      {config.branches.map((b, idx) => {
        const parsed = parseSimpleFeel(b.condition.expression);
        const isRaw = rawModeIds[b.id] ?? !parsed;
        const visualState = parsed ?? {
          variable: availableVariables[0]?.token ?? '',
          op: '=' as VisualOp,
          value: 'true',
        };
        const matchedVar = availableVariables.find((v) => v.token === visualState.variable);

        return (
          <div
            key={b.id}
            className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-2.5"
            data-testid={`condition-branch-${idx}`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <Input
                value={b.label}
                onChange={(e) => handleUpdateBranch(b.id, { label: e.target.value })}
                className="h-7 text-xs font-medium"
                placeholder="路径名称（如：高风险）"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                title={isRaw ? '切回可视化条件' : '切换到高级公式'}
                onClick={() =>
                  setRawModeIds((prev) => ({
                    ...prev,
                    [b.id]: !isRaw,
                  }))
                }
                data-testid={`condition-mode-toggle-${idx}`}
              >
                {isRaw ? (
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                ) : (
                  <Code2 className="h-3.5 w-3.5" />
                )}
              </Button>
              {config.branches.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() => handleDeleteBranch(b.id)}
                  aria-label={`删除条件 ${b.label}`}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                </Button>
              )}
            </div>

            {!isRaw ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--muted-foreground)]">
                    如果
                  </span>
                  <Input
                    value={matchedVar?.description || matchedVar?.label || visualState.variable}
                    onChange={(e) =>
                      handleUpdateBranch(b.id, {
                        expression: buildFeelExpression(
                          e.target.value,
                          visualState.op,
                          visualState.value,
                        ),
                      })
                    }
                    placeholder="点击右侧选择上游数据"
                    className="h-7 text-[11px]"
                    data-testid={`condition-visual-var-${idx}`}
                  />
                  <VariablePicker
                    variables={availableVariables}
                    triggerLabel="选择"
                    onSelect={(token) =>
                      handleUpdateBranch(b.id, {
                        expression: buildFeelExpression(
                          token,
                          visualState.op,
                          visualState.value,
                        ),
                      })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Select
                    value={visualState.op}
                    onValueChange={(op) =>
                      handleUpdateBranch(b.id, {
                        expression: buildFeelExpression(
                          visualState.variable,
                          op as VisualOp,
                          visualState.value,
                        ),
                      })
                    }
                  >
                    <SelectTrigger className="h-7 text-[11px]" data-testid={`condition-visual-op-${idx}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VISUAL_OPS.map((op) => (
                        <SelectItem key={op.value} value={op.value}>
                          {op.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Input
                    value={visualState.value}
                    onChange={(e) =>
                      handleUpdateBranch(b.id, {
                        expression: buildFeelExpression(
                          visualState.variable,
                          visualState.op,
                          e.target.value,
                        ),
                      })
                    }
                    placeholder="期望值（如 true / 0.02）"
                    className="h-7 text-[11px]"
                    data-testid={`condition-visual-val-${idx}`}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <Input
                    value={b.condition.expression}
                    onChange={(e) => handleUpdateBranch(b.id, { expression: e.target.value })}
                    className="h-8 font-mono text-[11px]"
                    placeholder="条件公式，如 nd_calc.output.passed = true"
                    data-testid={`condition-raw-expr-${idx}`}
                  />
                  <VariablePicker
                    variables={availableVariables}
                    triggerLabel="引用"
                    onSelect={(token) =>
                      handleUpdateBranch(b.id, {
                        expression: b.condition.expression
                          ? `${b.condition.expression} ${token}`
                          : token,
                      })
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--muted-foreground)]">
                  <span>优先级（数字越小越优先）</span>
                  <Input
                    type="number"
                    value={b.priority ?? 0}
                    onChange={(e) =>
                      handleUpdateBranch(b.id, { priority: Number(e.target.value) || 0 })
                    }
                    className="h-6 w-14 text-center text-[11px]"
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}

      <div className="rounded-lg border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
        <div>否则：以上条件均不满足时，自动走「兜底」路径</div>
        {hasAnyRaw && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="shrink-0 text-[10px]">兜底端口 ID：</span>
            <Input
              value={config.defaultBranchId}
              onChange={(e) =>
                onChange({
                  ...config,
                  defaultBranchId: e.target.value.trim() || config.defaultBranchId,
                })
              }
              className="h-6 font-mono text-[10px]"
              data-testid="condition-default-branch"
            />
          </div>
        )}
      </div>
    </div>
  );
}
