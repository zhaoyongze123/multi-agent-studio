import type { ColumnFiltersState, PaginationState, SortingState } from '@tanstack/react-table';

export type DataTableStateUpdater<T> = T | ((old: T) => T);

export interface DataTableUrlState {
  globalFilter: string;
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  pagination: PaginationState;
}

/** DataTable 状态控制接口：URL 同步与本地回退共用同一契约，页面不感知存储位置 */
export interface DataTableStateControls {
  globalFilter: string;
  setGlobalFilter: (updater: DataTableStateUpdater<string>) => void;
  sorting: SortingState;
  setSorting: (updater: DataTableStateUpdater<SortingState>) => void;
  columnFilters: ColumnFiltersState;
  setColumnFilters: (updater: DataTableStateUpdater<ColumnFiltersState>) => void;
  pagination: PaginationState;
  setPagination: (updater: DataTableStateUpdater<PaginationState>) => void;
  resetFilters: () => void;
}

export const DEFAULT_DATA_TABLE_PAGE_SIZE = 10;
export const DEFAULT_DATA_TABLE_URL_PREFIX = 'dt';

export function resolveDataTableUpdater<T>(updater: DataTableStateUpdater<T>, current: T): T {
  return typeof updater === 'function' ? (updater as (old: T) => T)(current) : updater;
}

export function getDataTablePageCount(totalRows: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, totalRows) / Math.max(1, pageSize)));
}

export function createDefaultDataTableState(
  pageSize = DEFAULT_DATA_TABLE_PAGE_SIZE,
): DataTableUrlState {
  return {
    globalFilter: '',
    sorting: [],
    columnFilters: [],
    pagination: { pageIndex: 0, pageSize },
  };
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) return null;
  return value;
}

function parseSorting(raw: string | null): SortingState {
  if (!raw) return [];
  const sorting: SortingState = [];
  for (const part of raw.split(',')) {
    const separator = part.lastIndexOf(':');
    if (separator <= 0) continue;
    const id = part.slice(0, separator).trim();
    const direction = part.slice(separator + 1).trim();
    if (!id || (direction !== 'asc' && direction !== 'desc')) continue;
    sorting.push({ id, desc: direction === 'desc' });
  }
  return sorting;
}

function serializeSorting(sorting: SortingState): string {
  return sorting.map((item) => `${item.id}:${item.desc ? 'desc' : 'asc'}`).join(',');
}

function parseColumnFilters(search: URLSearchParams, prefix: string): ColumnFiltersState {
  const filterPrefix = `${prefix}_filter_`;
  const filters: ColumnFiltersState = [];
  for (const [key, raw] of search.entries()) {
    if (!key.startsWith(filterPrefix)) continue;
    const columnId = key.slice(filterPrefix.length);
    if (!columnId) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
        filters.push({ id: columnId, value: parsed });
      } else if (typeof parsed === 'string') {
        filters.push({ id: columnId, value: parsed });
      }
    } catch {
      // 忽略手工编辑或旧版本写入的非法筛选参数，回退到未筛选状态
    }
  }
  return filters;
}

/** 从 URL query 解析表格状态：非法值回退默认值，保证分享/刷新可恢复且不抛错 */
export function parseDataTableUrlState(
  search: URLSearchParams,
  prefix = DEFAULT_DATA_TABLE_URL_PREFIX,
  defaultPageSize = DEFAULT_DATA_TABLE_PAGE_SIZE,
): DataTableUrlState {
  const page = parsePositiveInt(search.get(`${prefix}_page`)) ?? 1;
  const pageSize = parsePositiveInt(search.get(`${prefix}_pageSize`)) ?? defaultPageSize;
  return {
    globalFilter: search.get(`${prefix}_q`) ?? '',
    sorting: parseSorting(search.get(`${prefix}_sort`)),
    columnFilters: parseColumnFilters(search, prefix),
    pagination: { pageIndex: page - 1, pageSize },
  };
}

/** 将表格状态写回 URL：只写入非默认值并保留页面其他 query 参数 */
export function writeDataTableUrlState(
  current: URLSearchParams,
  state: DataTableUrlState,
  prefix = DEFAULT_DATA_TABLE_URL_PREFIX,
  defaultPageSize = DEFAULT_DATA_TABLE_PAGE_SIZE,
): URLSearchParams {
  const next = new URLSearchParams(current);
  const ownedKeys = [`${prefix}_q`, `${prefix}_sort`, `${prefix}_page`, `${prefix}_pageSize`];
  const filterPrefix = `${prefix}_filter_`;
  for (const key of Array.from(next.keys())) {
    if (ownedKeys.includes(key) || key.startsWith(filterPrefix)) {
      next.delete(key);
    }
  }

  if (state.globalFilter.trim().length > 0) {
    next.set(`${prefix}_q`, state.globalFilter);
  }
  if (state.sorting.length > 0) {
    next.set(`${prefix}_sort`, serializeSorting(state.sorting));
  }
  for (const filter of state.columnFilters) {
    if (filter.value === undefined || filter.value === null) continue;
    if (Array.isArray(filter.value) && filter.value.length === 0) continue;
    next.set(`${filterPrefix}${filter.id}`, JSON.stringify(filter.value));
  }
  if (state.pagination.pageIndex > 0) {
    next.set(`${prefix}_page`, String(state.pagination.pageIndex + 1));
  }
  if (state.pagination.pageSize !== defaultPageSize) {
    next.set(`${prefix}_pageSize`, String(state.pagination.pageSize));
  }
  return next;
}
