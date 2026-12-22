import { useCallback, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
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

/** URL 驱动的表格状态：URL 为唯一事实源，刷新、分享与前进后退均可恢复筛选/排序/分页 */
export function useDataTableUrlState(
  prefix = DEFAULT_DATA_TABLE_URL_PREFIX,
  defaultPageSize = DEFAULT_DATA_TABLE_PAGE_SIZE,
): DataTableStateControls {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const state = useMemo(
    () => parseDataTableUrlState(searchParams, prefix, defaultPageSize),
    [searchParams, prefix, defaultPageSize],
  );
  const commit = useCallback(
    (updater: (current: DataTableUrlState) => DataTableUrlState) => {
      // 表格数据变化会触发 TanStack Table 自动重置分页并回调 onPaginationChange：
      // 1. 无实际变化时不写入 URL，避免多余导航；
      // 2. 页面已跳转离开时跳过，避免相对路径 setSearchParams 把用户拉回旧路由。
      if (window.location.pathname !== location.pathname) return;
      const prev = new URLSearchParams(window.location.search);
      const next = writeDataTableUrlState(
        prev,
        updater(parseDataTableUrlState(prev, prefix, defaultPageSize)),
        prefix,
        defaultPageSize,
      );
      if (next.toString() === prev.toString()) return;
      setSearchParams(next, { replace: true });
    },
    [location.pathname, prefix, defaultPageSize, setSearchParams],
  );
  return useMemo(() => buildControls(state, commit), [state, commit]);
}
