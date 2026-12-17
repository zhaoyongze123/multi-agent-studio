import type { Table } from '@tanstack/react-table';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface DataTableViewOptionsProps<TData> {
  table: Table<TData>;
}

export function DataTableViewOptions<TData>({ table }: DataTableViewOptionsProps<TData>) {
  const hideableColumns = table
    .getAllColumns()
    .filter((column) => typeof column.accessorFn !== 'undefined' && column.getCanHide());

  if (hideableColumns.length === 0) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          列显示
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 p-2">
        <div className="mb-1.5 px-1 text-[11px] font-medium text-[var(--muted-foreground)]">
          显示列
        </div>
        <div className="space-y-1.5">
          {hideableColumns.map((column) => {
            const label =
              typeof column.columnDef.header === 'string'
                ? column.columnDef.header
                : column.id;
            return (
              <label
                key={column.id}
                className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-xs hover:bg-[var(--muted)]"
              >
                <Checkbox
                  checked={column.getIsVisible()}
                  onCheckedChange={(val) => column.toggleVisibility(Boolean(val))}
                />
                <span className="truncate">{label}</span>
              </label>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
