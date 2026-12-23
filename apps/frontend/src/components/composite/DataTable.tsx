import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  useNavigate as useTanStackNavigate,
  useSearch as useTanStackSearch,
} from '@tanstack/react-router';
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
  type PaginationState,
  type SortingState,
  type Updater,
  type VisibilityState,
} from '@tanstack/react-table';
import {
  DataTablePagination,
  DataTableToolbar,
} from '@/applications/admin/upstream/components/data-table';
import {
  useTableUrlState,
  type NavigateFn,
} from '@/applications/admin/upstream/hooks/use-table-url-state';
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { useViewportMode } from '../../hooks/useViewportMode.ts';
import { MOTION_TRANSITION } from '../../lib/motion.ts';
import { cn } from '../../lib/utils.ts';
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

export interface DataTableColumnMeta {
  className?: string;
  thClassName?: string;
  tdClassName?: string;
}

export interface FacetedFilterConfig {
  columnId: string;
  title: string;
  options: {
    label: string;
    value: string;
    icon?: React.ComponentType<{ className?: string }>;
  }[];
}

/** 服务端分页模式：页面负责按 pageIndex/pageSize 取数并回传总条数 */
export interface DataTableServerPagination {
  pageIndex: number;
  pageSize: number;
  totalRows: number;
  onPageChange: (pageIndex: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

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
  /** URL 驱动筛选/排序/分页的 query 参数前缀，默认 `dt`；多表格页面可分别指定 */
  urlStateKey?: string;
  /** 设为 false 关闭 URL 同步（仅保留本地状态） */
  syncUrl?: boolean;
  serverPagination?: DataTableServerPagination;
  'data-testid'?: string;
}

function getPageCount(totalRows: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, totalRows) / Math.max(1, pageSize)));
}

/**
 * 全仓唯一通用 DataTable：底层组合上游 shadcn-admin DataTableToolbar / DataTablePagination /
 * useTableUrlState + TanStack Table v8 + TanStack Router Search Params；
 * 自研扩展仅承担服务端分页、加载/错误/空状态与移动端优先列卡片视图。
 */
export function DataTable<TData>(props: DataTableProps<TData>) {
  const useUrlSync = props.syncUrl !== false && !props.serverPagination;
  return useUrlSync ? <RoutedDataTable {...props} /> : <LocalDataTable {...props} />;
}

function RoutedDataTable<TData>(props: DataTableProps<TData>) {
  const search = useTanStackSearch({ strict: false }) as Record<string, unknown>;
  const rawNavigate = useTanStackNavigate();
  const navigate: NavigateFn = (opts) => {
    void rawNavigate({
      search: opts.search as never,
      replace: opts.replace,
    });
  };
  return <DataTableCore {...props} search={search} navigate={navigate} />;
}

function LocalDataTable<TData>(props: DataTableProps<TData>) {
  const [localSearch, setLocalSearch] = useState<Record<string, unknown>>({});
  const navigate: NavigateFn = (opts) => {
    setLocalSearch((prev) => {
      if (opts.search === true) return prev;
      if (typeof opts.search === 'function') return opts.search(prev);
      return opts.search;
    });
  };
  return <DataTableCore {...props} search={localSearch} navigate={navigate} />;
}

function DataTableCore<TData>({
  search,
  navigate,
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
  urlStateKey = 'dt',
  serverPagination,
  'data-testid': testId,
}: DataTableProps<TData> & {
  search: Record<string, unknown>;
  navigate: NavigateFn;
}) {
  const viewportMode = useViewportMode();
  const isMobile = viewportMode === 'mobile';
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});

  const columnFilterCfgs = useMemo(
    () =>
      facetedFilters.map((f) => ({
        columnId: f.columnId,
        searchKey: `${urlStateKey}_${f.columnId}`,
        type: 'array' as const,
      })),
    [facetedFilters, urlStateKey],
  );

  const {
    globalFilter,
    onGlobalFilterChange,
    columnFilters,
    onColumnFiltersChange,
    pagination,
    onPaginationChange,
  } = useTableUrlState({
    search,
    navigate,
    pagination: {
      pageKey: `${urlStateKey}_page`,
      pageSizeKey: `${urlStateKey}_size`,
      defaultPage: 1,
      defaultPageSize: pageSize,
    },
    globalFilter: {
      enabled: true,
      key: `${urlStateKey}_q`,
      trim: false,
    },
    columnFilters: columnFilterCfgs,
  });

  const paginationState: PaginationState = serverPagination
    ? { pageIndex: serverPagination.pageIndex, pageSize: serverPagination.pageSize }
    : pagination;
  const serverPageCount = serverPagination
    ? getPageCount(serverPagination.totalRows, serverPagination.pageSize)
    : undefined;

  const handlePaginationChange = (updater: Updater<PaginationState>) => {
    if (!serverPagination) {
      onPaginationChange(updater);
      return;
    }
    const next = typeof updater === 'function' ? updater(paginationState) : updater;
    if (next.pageSize !== paginationState.pageSize) {
      serverPagination.onPageSizeChange(next.pageSize);
    }
    if (next.pageIndex !== paginationState.pageIndex) {
      serverPagination.onPageChange(next.pageIndex);
    }
  };

  const handleColumnFiltersChange = (updater: Updater<ColumnFiltersState>) => {
    onColumnFiltersChange(updater);
  };

  const table = useReactTable({
    data,
    columns,
    state: {
      globalFilter,
      sorting,
      columnFilters,
      columnVisibility,
      pagination: paginationState,
    },
    onGlobalFilterChange,
    onSortingChange: setSorting,
    onColumnFiltersChange: handleColumnFiltersChange,
    onPaginationChange: handlePaginationChange,
    onColumnVisibilityChange: setColumnVisibility,
    manualPagination: Boolean(serverPagination),
    pageCount: serverPageCount,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  const showToolbar =
    searchable || facetedFilters.length > 0 || enableColumnVisibility || Boolean(toolbarExtra);

  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>, row: TData) => {
    if (!onRowClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick(row);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4" data-testid={testId}>
      {showToolbar && (
        <DataTableToolbar
          table={table}
          searchable={searchable}
          searchPlaceholder={searchPlaceholder}
          filters={facetedFilters}
          enableColumnVisibility={enableColumnVisibility}
          toolbarExtra={toolbarExtra}
        />
      )}

      <TransitionPanel
        activeIndex={isLoading ? 0 : table.getRowModel().rows.length === 0 ? 1 : 2}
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
                    role={onRowClick ? 'button' : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    onKeyDown={(event) => handleCardKeyDown(event, row.original)}
                    className={`rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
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
                        className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border)]/60 pt-2 [&_a]:min-h-9 [&_a]:min-w-9 [&_button]:min-h-9 [&_button]:min-w-9"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        {flexRender(actionCell.column.columnDef.cell, actionCell.getContext())}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div>
              <Table>
                <TableHeader>
                  {table.getHeaderGroups().map((hg) => (
                    <TableRow key={hg.id}>
                      {hg.headers.map((header) => {
                        const meta = header.column.columnDef.meta as DataTableColumnMeta | undefined;
                        return (
                          <TableHead key={header.id} className={cn(meta?.className, meta?.thClassName)}>
                            {header.isPlaceholder
                              ? null
                              : flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        );
                      })}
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
                      {row.getVisibleCells().map((cell) => {
                        const meta = cell.column.columnDef.meta as DataTableColumnMeta | undefined;
                        return (
                          <TableCell key={cell.id} className={cn(meta?.className, meta?.tdClassName)}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <DataTablePagination
            table={table}
            totalRows={serverPagination?.totalRows}
            pageCount={serverPageCount}
          />
        </div>
      </TransitionPanel>
    </div>
  );
}
