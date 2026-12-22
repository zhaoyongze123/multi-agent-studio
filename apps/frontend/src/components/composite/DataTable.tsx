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
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { useViewportMode } from '../../hooks/useViewportMode.ts';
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
  const viewportMode = useViewportMode();
  const isMobile = viewportMode === 'mobile';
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
        activeIndex={
          isLoading ? 0 : table.getRowModel().rows.length === 0 ? 1 : 2
        }
        transition={MOTION_TRANSITION.fast}
      >
        <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
        <EmptyState title={emptyTitle} description={emptyDescription} />
        <div className="space-y-3">
            {isMobile ? (
              /* 移动端（< 768px）：优先列卡片视图，避免宽表格横向挤压与裁切 */
              <div className="space-y-2.5" data-testid="data-table-mobile-cards">
                {table.getRowModel().rows.map((row) => {
                  const cells = row.getVisibleCells();
                  const primaryCell = cells[0];
                  const actionCell = cells.find((c) => c.column.id === 'actions');
                  const detailCells = cells.filter(
                    (c, idx) => idx > 0 && c.column.id !== 'actions',
                  );
                  return (
                    <div
                      key={row.id}
                      onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                      className={`rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 text-xs ${
                        onRowClick ? 'cursor-pointer active:bg-[var(--accent)]/40' : ''
                      }`}
                    >
                      {primaryCell && (
                        <div className="min-w-0 font-medium text-[var(--foreground)]">
                          {flexRender(primaryCell.column.columnDef.cell, primaryCell.getContext())}
                        </div>
                      )}
                      {detailCells.length > 0 && (
                        <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[var(--border)]/60 pt-2.5">
                          {detailCells.map((cell) => {
                            const headerLabel =
                              typeof cell.column.columnDef.header === 'string'
                                ? cell.column.columnDef.header
                                : cell.column.id;
                            return (
                              <div key={cell.id} className="min-w-0 space-y-0.5">
                                <dt className="truncate text-[10px] font-medium text-[var(--muted-foreground)]">
                                  {headerLabel}
                                </dt>
                                <dd className="min-w-0 break-words text-[var(--foreground)]">
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </dd>
                              </div>
                            );
                          })}
                        </dl>
                      )}
                      {actionCell && (
                        <div
                          className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border)]/60 pt-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {flexRender(actionCell.column.columnDef.cell, actionCell.getContext())}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* 平板与桌面端（>= 768px）：完整表格视图 */
              <div>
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
              </div>
            )}

            <DataTablePagination table={table} />
        </div>
      </TransitionPanel>
    </div>
  );
}
