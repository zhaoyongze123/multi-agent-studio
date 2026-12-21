import { useMemo, useState } from 'react';
import { Braces, Plus, Search } from 'lucide-react';
import type { resolveAvailableVariables } from '@studio/variable-engine';
import type { ValueType } from '@studio/workflow-dsl';
import { Badge } from '../ui/badge.tsx';

export type AvailableVariable = ReturnType<typeof resolveAvailableVariables>[number];
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover.tsx';

export interface VariablePickerProps {
  variables: AvailableVariable[];
  onSelect: (token: string) => void;
  triggerLabel?: string;
}

const TYPE_LABELS: Record<ValueType, string> = {
  string: '文本',
  number: '数字',
  boolean: '是/否',
  object: '对象',
  array: '列表',
  file_ref: '文件',
  artifact_ref: '产物',
};

function resolveGroupTitle(v: AvailableVariable): string {
  if (v.scope === 'start') return '用户输入';
  if (v.scope === 'state') return '流程状态';
  if (v.scope === 'loop') return '循环上下文';
  if (v.scope === 'env') return '环境变量';
  const dotIdx = v.label.indexOf('.');
  return dotIdx > 0 ? v.label.slice(0, dotIdx) : v.sourceId ?? '上游节点';
}

function resolveFriendlyName(v: AvailableVariable): string {
  if (v.description?.trim()) return v.description.trim();
  const dotIdx = v.label.indexOf('.');
  return dotIdx > 0 ? v.label.slice(dotIdx + 1) : v.label;
}

/**
 * L3 VariablePicker: 按来源分组的业务友好变量选择器。
 */
export function VariablePicker({
  variables,
  onSelect,
  triggerLabel = '引用数据',
}: VariablePickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = !q
      ? variables
      : variables.filter(
          (v) =>
            v.token.toLowerCase().includes(q) ||
            v.label.toLowerCase().includes(q) ||
            (v.description ?? '').toLowerCase().includes(q),
        );

    const map = new Map<string, AvailableVariable[]>();
    for (const item of filtered) {
      const group = resolveGroupTitle(item);
      const list = map.get(group) ?? [];
      list.push(item);
      map.set(group, list);
    }
    return Array.from(map.entries());
  }, [variables, search]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="variable-picker-trigger"
          disabled={variables.length === 0}
        >
          <Braces className="h-3.5 w-3.5" />
          {triggerLabel}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="end">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索数据名称或来源..."
            className="h-7 pl-8 text-xs"
          />
        </div>
        <div className="max-h-64 space-y-2.5 overflow-y-auto">
          {grouped.length === 0 ? (
            <div className="py-4 text-center text-[11px] text-[var(--muted-foreground)]">
              暂无可引用的上游数据
            </div>
          ) : (
            grouped.map(([groupName, items]) => (
              <div key={groupName} className="space-y-1">
                <div className="px-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  {groupName}
                </div>
                {items.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => {
                      onSelect(v.token);
                      setOpen(false);
                      setSearch('');
                    }}
                    className="flex w-full items-start justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--accent)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--foreground)]">
                        <Plus className="h-3 w-3 shrink-0 text-[var(--primary)]" />
                        <span className="truncate">{resolveFriendlyName(v)}</span>
                      </div>
                      <div className="truncate pl-4 font-mono text-[10px] text-[var(--muted-foreground)]">
                        {v.token}
                      </div>
                      {v.example !== undefined && (
                        <div className="truncate pl-4 text-[10px] text-[var(--muted-foreground)]">
                          示例：{typeof v.example === 'string' ? v.example : JSON.stringify(v.example)}
                        </div>
                      )}
                    </div>
                    <Badge variant="default" className="shrink-0 text-[10px]">
                      {TYPE_LABELS[v.type] ?? v.type}
                    </Badge>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
