import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { useInRouterContext } from 'react-router-dom';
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
  type PaginationState,
  type Updater,
  type VisibilityState,
} from '@tanstack/react-table';
import { DataTablePagination } from '../blocks/data-table/DataTablePagination.tsx';
import {
  DataTableToolbar,
  type FacetedFilterConfig,
} from '../blocks/data-table/DataTableToolbar.tsx';
import {
  DEFAULT_DATA_TABLE_PAGE_SIZE,
  DEFAULT_DATA_TABLE_URL_PREFIX,
  getDataTablePageCount,
  resolveDataTableUpdater,
  type DataTableStateControls,
} from '../blocks/data-table/data-table-url-state.ts';
import {
  useDataTableLocalState,
  useDataTableUrlState,
} from '../blocks/data-table/useDataTableUrlState.ts';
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

/**
 * L3 DataTable: 统一封装 TanStack Table v8 + shadcn-admin DataTable Toolbar/Filter/Pagination + 语义化 <Table>。
 * - 客户端模式：筛选/排序/分页状态默认同步到 URL，刷新与分享可恢复；
 * - 服务端模式：传入 serverPagination 后由页面提供当前页数据与总条数，DataTable 不再本地切片；
 * - 页面只需提供数据、Columns 与业务操作。
 */
export function DataTable<TData>(props: DataTableProps<TData>) {
  const inRouter = useInRouterContext();
  const useUrlState = inRouter && props.syncUrl !== false && !props.serverPagination;
  return useUrlState ? <RoutedDataTable {...props} /> : <LocalDataTable {...props} />;
}

function RoutedDataTable<TData>(props: DataTableProps<TData>) {
  const state = useDataTableUrlState(
    props.urlStateKey ?? DEFAULT_DATA_TABLE_URL_PREFIX,
    props.pageSize ?? DEFAULT_DATA_TABLE_PAGE_SIZE,
  );
  return <DataTableView {...props} state={state} />;
}

function LocalDataTable<TData>(props: DataTableProps<TData>) {
  const state = useDataTableLocalState(props.pageSize ?? DEFAULT_DATA_TABLE_PAGE_SIZE);
  return <DataTableView {...props} state={state} />;
}

function DataTableView<TData>({
  state,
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
  onRowClick,
  serverPagination,
  'data-testid': testId,
}: DataTableProps<TData> & { state: DataTableStateControls }) {
  const viewportMode = useViewportMode();
  const isMobile = viewportMode === 'mobile';
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});

  const paginationState: PaginationState = serverPagination
    ? { pageIndex: serverPagination.pageIndex, pageSize: serverPagination.pageSize }
    : state.pagination;
  const serverPageCount = serverPagination
    ? getDataTablePageCount(serverPagination.totalRows, serverPagination.pageSize)
    : undefined;

  const handlePaginationChange = (updater: Updater<PaginationState>) => {
    if (!serverPagination) {
      state.setPagination(updater);
      return;
    }
    const next = resolveDataTableUpdater(updater, paginationState);
    if (next.pageSize !== paginationState.pageSize) {
      serverPagination.onPageSizeChange(next.pageSize);
    }
    if (next.pageIndex !== paginationState.pageIndex) {
      serverPagination.onPageChange(next.pageIndex);
    }
  };

  const table = useReactTable({
    data,
    columns,
    state: {
      globalFilter: state.globalFilter,
      sorting: state.sorting,
      columnFilters: state.columnFilters,
      columnVisibility,
      pagination: paginationState,
    },
    onGlobalFilterChange: state.setGlobalFilter,
    onSortingChange: state.setSorting,
    onColumnFiltersChange: state.setColumnFilters,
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

  const handleCardKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
    row: TData,
  ) => {
    if (!onRowClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick(row);
    }
  };

  return (
    <div className="space-y-3" data-testid={testId}>
      {showToolbar && (
        <DataTableToolbar
          table={table}
          searchable={searchable}
          searchPlaceholder={searchPlaceholder}
          globalFilter={state.globalFilter}
          onGlobalFilterChange={state.setGlobalFilter}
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
