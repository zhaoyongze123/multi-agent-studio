import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { AnimatedBackgroundIndicator } from '@/components/motion-primitives/animated-background';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  keywords?: string;
  onSelect: () => void;
}

export function CommandDialog({
  open,
  onOpenChange,
  placeholder = '搜索会话或快捷操作...',
  emptyText = '未找到匹配项',
  items,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeholder?: string;
  emptyText?: string;
  items: CommandItem[];
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const hay = `${item.label} ${item.description ?? ''} ${item.keywords ?? ''} ${item.group}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const safeIdx = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="max-w-md overflow-hidden p-0">
        <DialogTitle className="sr-only">快速搜索与跳转</DialogTitle>
        <div className="flex items-center border-b border-[var(--border)] px-3 py-2">
          <Search className="mr-2 h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) =>
                  filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[safeIdx]) {
                e.preventDefault();
                filtered[safeIdx].onSelect();
                onOpenChange(false);
              }
            }}
            placeholder={placeholder}
            data-testid="command-dialog-input"
            className="h-8 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          />
          <kbd className="ml-2 shrink-0 rounded border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted-foreground)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
              {emptyText}
            </div>
          ) : (
            (() => {
              let runningIdx = 0;
              return grouped.map(([groupName, groupItems]) => (
                <div key={groupName} className="mb-1.5 last:mb-0">
                  <div className="px-2 py-1 text-[10px] font-medium text-[var(--muted-foreground)]">
                    {groupName}
                  </div>
                  {groupItems.map((item) => {
                    const idx = runningIdx++;
                    const isSelected = idx === safeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          item.onSelect();
                          onOpenChange(false);
                        }}
                        className={cn(
                          'relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-[var(--foreground)] transition-colors',
                          !isSelected && 'hover:bg-[var(--accent)]/40',
                        )}
                      >
                        <AnimatedBackgroundIndicator
                          active={isSelected}
                          layoutGroupId="command-dialog-active"
                          transition={MOTION_TRANSITION.layout}
                          className="rounded-md bg-[var(--accent)]"
                        />
                        {item.icon && (
                          <span className="relative z-10 shrink-0 text-[var(--muted-foreground)]">
                            {item.icon}
                          </span>
                        )}
                        <div className="relative z-10 min-w-0 flex-1">
                          <div className="truncate font-medium">{item.label}</div>
                          {item.description && (
                            <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                              {item.description}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ));
            })()
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
