import { Plus, Trash2 } from 'lucide-react';
import type { WorkflowNode } from '@studio/workflow-dsl';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';

export type ParallelNodeConfig = Extract<WorkflowNode, { type: 'parallel' }>['config'];

export interface ParallelNodeEditorProps {
  config: ParallelNodeConfig;
  onChange: (next: ParallelNodeConfig) => void;
}

/**
 * L3 ParallelNodeEditor: 配置并行节点的分支端口、汇合策略、失败策略与合并策略。
 */
export function ParallelNodeEditor({ config, onChange }: ParallelNodeEditorProps) {
  const handleAddBranch = () => {
    const idx = config.branches.length + 1;
    let candidate = `branch_${idx}`;
    const existing = new Set(config.branches);
    let n = idx;
    while (existing.has(candidate)) {
      n += 1;
      candidate = `branch_${n}`;
    }
    onChange({ ...config, branches: [...config.branches, candidate] });
  };

  return (
    <div className="space-y-3" data-testid="parallel-node-editor">
      <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--foreground)]">
            并行分支端口 ({config.branches.length})
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddBranch}
            data-testid="parallel-add-branch"
          >
            <Plus className="h-3 w-3" /> 新增分支
          </Button>
        </div>
        <div className="space-y-1.5">
          {config.branches.map((branch, idx) => (
            <div key={`${idx}-${branch}`} className="flex items-center gap-1.5">
              <Input
                value={branch}
                onChange={(e) => {
                  const val = e.target.value.trim() || branch;
                  onChange({
                    ...config,
                    branches: config.branches.map((b, i) => (i === idx ? val : b)),
                  });
                }}
                className="h-7 font-mono text-[11px]"
                data-testid={`parallel-branch-input-${idx}`}
              />
              {config.branches.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() =>
                    onChange({
                      ...config,
                      branches: config.branches.filter((_, i) => i !== idx),
                    })
                  }
                  aria-label={`删除并行分支 ${branch}`}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            汇合策略 (joinPolicy)
          </label>
          <Select
            value={config.joinPolicy}
            onValueChange={(val) =>
              onChange({ ...config, joinPolicy: val as ParallelNodeConfig['joinPolicy'] })
            }
          >
            <SelectTrigger data-testid="parallel-join-policy">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部完成 (all)</SelectItem>
              <SelectItem value="any">任一完成 (any)</SelectItem>
              <SelectItem value="n_of_m">满足 N 个 (n_of_m)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {config.joinPolicy === 'n_of_m' ? (
          <div>
            <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
              至少完成分支数 (joinCount)
            </label>
            <Input
              type="number"
              min={1}
              max={config.branches.length}
              value={config.joinCount ?? 1}
              onChange={(e) =>
                onChange({
                  ...config,
                  joinCount: Math.min(config.branches.length, Math.max(1, Number(e.target.value) || 1)),
                })
              }
            />
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
              失败策略 (failurePolicy)
            </label>
            <Select
              value={config.failurePolicy}
              onValueChange={(val) =>
                onChange({ ...config, failurePolicy: val as ParallelNodeConfig['failurePolicy'] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fail_fast">快速失败 (fail_fast)</SelectItem>
                <SelectItem value="collect_partial">收集部分结果 (collect_partial)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {config.joinPolicy === 'n_of_m' && (
          <div>
            <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
              失败策略 (failurePolicy)
            </label>
            <Select
              value={config.failurePolicy}
              onValueChange={(val) =>
                onChange({ ...config, failurePolicy: val as ParallelNodeConfig['failurePolicy'] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fail_fast">快速失败 (fail_fast)</SelectItem>
                <SelectItem value="collect_partial">收集部分结果 (collect_partial)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            结果合并方式 (mergeStrategy)
          </label>
          <Select
            value={config.mergeStrategy}
            onValueChange={(val) =>
              onChange({ ...config, mergeStrategy: val as ParallelNodeConfig['mergeStrategy'] })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="by_branch_key">按分支键映射 (by_branch_key)</SelectItem>
              <SelectItem value="array">合并为数组 (array)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
