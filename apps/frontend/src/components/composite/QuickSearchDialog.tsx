import type { ReactNode } from 'react';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

export interface QuickSearchItem {
  id: string;
  group: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

/**
 * 用户端快速搜索业务组合：复用官方 shadcn CommandDialog/Command 原语，
 * 仅负责把会话与快捷操作映射为 CommandGroup/CommandItem。
 */
export function QuickSearchDialog({
  open,
  onOpenChange,
  items,
  placeholder = '搜索会话或快捷操作...',
  emptyText = '未找到匹配项',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: QuickSearchItem[];
  placeholder?: string;
  emptyText?: string;
}) {
  const groups = new Map<string, QuickSearchItem[]>();
  for (const item of items) {
    const list = groups.get(item.group) ?? [];
    list.push(item);
    groups.set(item.group, list);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="快速搜索与跳转"
      description="搜索会话或快捷操作"
      showCloseButton={false}
    >
      <CommandInput
        data-testid="command-dialog-input"
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <CommandList>
        <CommandEmpty>{emptyText}</CommandEmpty>
        {Array.from(groups.entries()).map(([groupName, groupItems]) => (
          <CommandGroup key={groupName} heading={groupName}>
            {groupItems.map((item) => (
              <CommandItem
                key={item.id}
                value={`${item.group} ${item.label} ${item.description ?? ''}`}
                onSelect={() => {
                  item.onSelect();
                  onOpenChange(false);
                }}
              >
                {item.icon}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.label}</span>
                  {item.description && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.description}
                    </span>
                  )}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
