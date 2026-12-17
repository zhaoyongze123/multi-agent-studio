import { useMemo, useState } from 'react';
import { Braces, Plus, Search } from 'lucide-react';
import type { resolveAvailableVariables } from '@studio/variable-engine';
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

/**
 * L3 VariablePicker: 基于 Popover 的上游变量选择器，按作用域与类型展示并支持搜索。
 */
export function VariablePicker({
  variables,
  onSelect,
  triggerLabel = '插入变量',
}: VariablePickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return variables;
    return variables.filter(
      (v) =>
        v.token.toLowerCase().includes(q) ||
        (v.description ?? '').toLowerCase().includes(q) ||
        v.scope.toLowerCase().includes(q),
    );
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
            placeholder="搜索变量 token 或说明..."
            className="h-7 pl-8 text-xs"
          />
        </div>
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="py-4 text-center text-[11px] text-[var(--muted-foreground)]">
              无匹配上游变量
            </div>
          ) : (
            filtered.map((v) => (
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
                  <div className="flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--foreground)]">
                    <Plus className="h-3 w-3 shrink-0 text-[var(--primary)]" />
                    <span className="truncate">{v.token}</span>
                  </div>
                  {v.description && (
                    <div className="truncate pl-4 text-[10px] text-[var(--muted-foreground)]">
                      {v.description}
                    </div>
                  )}
                </div>
                <Badge variant="default" className="shrink-0 font-mono text-[10px]">
                  {v.type}
                </Badge>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
