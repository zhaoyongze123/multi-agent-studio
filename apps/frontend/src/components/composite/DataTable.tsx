import { useState, type ReactNode } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { DataTablePagination } from '../blocks/data-table/DataTablePagination.tsx';
import {
  DataTableToolbar,
  type FacetedFilterConfig,
} from '../blocks/data-table/DataTableToolbar.tsx';
import { TransitionPanel } from '../motion-primitives/transition-panel.tsx';
import { MOTION_TRANSITION } from '../../lib/motion.ts';
import { Skeleton } from '../ui/skeleton.tsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table.tsx';
import { EmptyState } from './EmptyState.tsx';
import { ErrorState } from './ErrorState.tsx';

export interface DataTableProps<TData> {
  data: TData[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<TData, any>[];
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  facetedFilters?: FacetedFilterConfig[];
  enableColumnVisibility?: boolean;
  toolbarExtra?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
  onRowClick?: (row: TData) => void;
  'data-testid'?: string;
}

/**
 * L3 DataTable: 统一封装 TanStack Table v8 + shadcn-admin DataTable Toolbar/Filter/Pagination + 语义化 <Table>。
 */
export function DataTable<TData>({
  data,
  columns,
  isLoading = false,
  error,
  onRetry,
  searchable = false,
  searchPlaceholder = '搜索...',
  facetedFilters = [],
  enableColumnVisibility = false,
  toolbarExtra,
  emptyTitle = '暂无数据',
  emptyDescription,
  pageSize = 10,
  onRowClick,
  'data-testid': testId,
}: DataTableProps<TData>) {
  const [globalFilter, setGlobalFilter] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter, sorting, columnFilters, columnVisibility },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    initialState: {
      pagination: { pageSize },
    },
  });

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  const showToolbar =
    searchable || facetedFilters.length > 0 || enableColumnVisibility || Boolean(toolbarExtra);

  return (
    <div className="space-y-3" data-testid={testId}>
      {showToolbar && (
        <DataTableToolbar
          table={table}
          searchable={searchable}
          searchPlaceholder={searchPlaceholder}
          globalFilter={globalFilter}
          onGlobalFilterChange={setGlobalFilter}
          facetedFilters={facetedFilters}
          enableColumnVisibility={enableColumnVisibility}
          toolbarExtra={toolbarExtra}
        />
      )}

      <TransitionPanel
        activeKey={
          isLoading ? 'loading' : table.getRowModel().rows.length === 0 ? 'empty' : 'table'
        }
        transition={MOTION_TRANSITION.fast}
      >
        {isLoading ? (
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : table.getRowModel().rows.length === 0 ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : (
          <div className="space-y-3">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((header) => (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    className={onRowClick ? 'cursor-pointer' : undefined}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <DataTablePagination table={table} />
          </div>
        )}
      </TransitionPanel>
    </div>
  );
}
