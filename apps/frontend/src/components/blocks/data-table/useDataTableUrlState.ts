import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import type { ColumnFiltersState, PaginationState, SortingState } from '@tanstack/react-table';
import {
  DEFAULT_DATA_TABLE_PAGE_SIZE,
  DEFAULT_DATA_TABLE_URL_PREFIX,
  createDefaultDataTableState,
  parseDataTableUrlState,
  resolveDataTableUpdater,
  writeDataTableUrlState,
  type DataTableStateControls,
  type DataTableUrlState,
} from './data-table-url-state';

function buildControls(
  state: DataTableUrlState,
  commit: (updater: (current: DataTableUrlState) => DataTableUrlState) => void,
): DataTableStateControls {
  return {
    globalFilter: state.globalFilter,
    setGlobalFilter: (updater) =>
      commit((current) => ({
        ...current,
        globalFilter: resolveDataTableUpdater(updater, current.globalFilter),
        // 筛选条件变化后回到第一页，避免停留在空页
        pagination: { ...current.pagination, pageIndex: 0 },
      })),
    sorting: state.sorting,
    setSorting: (updater) =>
      commit((current) => ({
        ...current,
        sorting: resolveDataTableUpdater<SortingState>(updater, current.sorting),
      })),
    columnFilters: state.columnFilters,
    setColumnFilters: (updater) =>
      commit((current) => ({
        ...current,
        columnFilters: resolveDataTableUpdater<ColumnFiltersState>(updater, current.columnFilters),
        pagination: { ...current.pagination, pageIndex: 0 },
      })),
    pagination: state.pagination,
    setPagination: (updater) =>
      commit((current) => {
        const next = resolveDataTableUpdater<PaginationState>(updater, current.pagination);
        return {
          ...current,
          pagination: {
            pageIndex: Math.max(0, next.pageIndex),
            pageSize: Math.max(1, next.pageSize),
          },
        };
      }),
    resetFilters: () =>
      commit((current) => ({
        ...current,
        globalFilter: '',
        columnFilters: [],
        pagination: { ...current.pagination, pageIndex: 0 },
      })),
  };
}

/** 无 Router 上下文或显式关闭 URL 同步时的本地状态回退（Storybook / 嵌入式表格） */
export function useDataTableLocalState(
  defaultPageSize = DEFAULT_DATA_TABLE_PAGE_SIZE,
): DataTableStateControls {
  const [state, setState] = useState<DataTableUrlState>(() =>
    createDefaultDataTableState(defaultPageSize),
  );
  const commit = useCallback((updater: (current: DataTableUrlState) => DataTableUrlState) => {
    setState((current) => updater(current));
  }, []);
  return useMemo(() => buildControls(state, commit), [state, commit]);
}

const URL_SEARCH_EVENT = 'studio:url-search-change';

function subscribeUrlSearch(callback: () => void): () => void {
  window.addEventListener('popstate', callback);
  window.addEventListener(URL_SEARCH_EVENT, callback);
  return () => {
    window.removeEventListener('popstate', callback);
    window.removeEventListener(URL_SEARCH_EVENT, callback);
  };
}

function getUrlSearchSnapshot(): string {
  return typeof window === 'undefined' ? '' : window.location.search;
}

/** URL 驱动的表格状态：URL 为唯一事实源，刷新、分享与前进后退均可恢复筛选/排序/分页 */
export function useDataTableUrlState(
  prefix = DEFAULT_DATA_TABLE_URL_PREFIX,
  defaultPageSize = DEFAULT_DATA_TABLE_PAGE_SIZE,
): DataTableStateControls {
  const searchString = useSyncExternalStore(
    subscribeUrlSearch,
    getUrlSearchSnapshot,
    () => '',
  );
  const state = useMemo(
    () => parseDataTableUrlState(new URLSearchParams(searchString), prefix, defaultPageSize),
    [searchString, prefix, defaultPageSize],
  );
  const mountPathname = useMemo(
    () => (typeof window === 'undefined' ? '/' : window.location.pathname),
    [],
  );
  const commit = useCallback(
    (updater: (current: DataTableUrlState) => DataTableUrlState) => {
      if (typeof window === 'undefined') return;
      if (window.location.pathname !== mountPathname) return;
      const prev = new URLSearchParams(window.location.search);
      const next = writeDataTableUrlState(
        prev,
        updater(parseDataTableUrlState(prev, prefix, defaultPageSize)),
        prefix,
        defaultPageSize,
      );
      if (next.toString() === prev.toString()) return;
      const nextQuery = next.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
      window.dispatchEvent(new Event(URL_SEARCH_EVENT));
    },
    [mountPathname, prefix, defaultPageSize],
  );
  return useMemo(() => buildControls(state, commit), [state, commit]);
}
