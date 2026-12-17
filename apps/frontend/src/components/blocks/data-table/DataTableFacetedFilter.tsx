import type { Column } from '@tanstack/react-table';
import { Check, PlusCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export interface FacetedFilterOption {
  label: string;
  value: string;
}

interface DataTableFacetedFilterProps<TData, TValue> {
  column?: Column<TData, TValue>;
  title: string;
  options: FacetedFilterOption[];
}

export function DataTableFacetedFilter<TData, TValue>({
  column,
  title,
  options,
}: DataTableFacetedFilterProps<TData, TValue>) {
  const facets = column?.getFacetedUniqueValues();
  const selectedValues = new Set((column?.getFilterValue() as string[] | undefined) ?? []);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 border-dashed">
          <PlusCircle className="h-3.5 w-3.5" />
          <span>{title}</span>
          {selectedValues.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              <Badge variant="default" className="rounded-sm px-1 font-normal">
                {selectedValues.size}
              </Badge>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1.5" align="start">
        <div className="space-y-0.5">
          {options.map((option) => {
            const isSelected = selectedValues.has(option.value);
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  const next = new Set(selectedValues);
                  if (isSelected) {
                    next.delete(option.value);
                  } else {
                    next.add(option.value);
                  }
                  const arr = Array.from(next);
                  column?.setFilterValue(arr.length > 0 ? arr : undefined);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-[var(--muted)]"
              >
                <span
                  className={cn(
                    'flex h-4 w-4 items-center justify-center rounded-[4px] border border-[var(--border)]',
                    isSelected
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                      : 'opacity-60',
                  )}
                >
                  {isSelected && <Check className="h-3 w-3" />}
                </span>
                <span className="flex-1 truncate">{option.label}</span>
                {facets?.get(option.value) !== undefined && (
                  <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                    {facets.get(option.value)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {selectedValues.size > 0 && (
          <>
            <Separator className="my-1.5" />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-center text-xs"
              onClick={() => column?.setFilterValue(undefined)}
            >
              清除筛选
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
