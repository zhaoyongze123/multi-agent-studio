import type { ReactNode } from 'react';
import type { Table } from '@tanstack/react-table';
import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DataTableFacetedFilter,
  DataTableViewOptions,
} from '@/applications/admin/upstream/components/data-table';
import type { FacetedFilterOption } from './DataTableFacetedFilter.tsx';

export interface FacetedFilterConfig {
  columnId: string;
  title: string;
  options: FacetedFilterOption[];
}

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  searchable?: boolean;
  searchPlaceholder?: string;
  globalFilter: string;
  onGlobalFilterChange: (value: string) => void;
  facetedFilters?: FacetedFilterConfig[];
  enableColumnVisibility?: boolean;
  toolbarExtra?: ReactNode;
}

export function DataTableToolbar<TData>({
  table,
  searchable = false,
  searchPlaceholder = '搜索...',
  globalFilter,
  onGlobalFilterChange,
  facetedFilters = [],
  enableColumnVisibility = false,
  toolbarExtra,
}: DataTableToolbarProps<TData>) {
  const isFiltered = table.getState().columnFilters.length > 0 || globalFilter.trim().length > 0;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {searchable && (
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <Input
              value={globalFilter}
              onChange={(e) => onGlobalFilterChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 pl-8"
            />
          </div>
        )}

        {facetedFilters.map((filter) => (
          <DataTableFacetedFilter
            key={filter.columnId}
            column={table.getColumn(filter.columnId)}
            title={filter.title}
            options={filter.options}
          />
        ))}

        {isFiltered && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2"
            onClick={() => {
              table.resetColumnFilters();
              onGlobalFilterChange('');
            }}
          >
            重置
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {enableColumnVisibility && <DataTableViewOptions table={table} />}
        {toolbarExtra}
      </div>
    </div>
  );
}
