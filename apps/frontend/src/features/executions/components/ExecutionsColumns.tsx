import { useMemo } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { DataTableColumnHeader } from '@/applications/admin/upstream/components/data-table';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import type { RunRecord } from '@/lib/api';

const columnHelper = createColumnHelper<RunRecord>();

/** 执行记录表格列定义：状态列筛选值需与页面 facetedFilters 选项保持一致 */
export function useExecutionsColumns() {
  return useMemo(
    () => [
      columnHelper.accessor('id', {
        header: 'Run ID',
        cell: (info) => <span className="font-mono font-medium">{info.getValue()}</span>,
      }),
      columnHelper.accessor('workflowId', {
        header: '流程',
        cell: (info) => <span className="font-mono text-[11px]">{info.getValue()}</span>,
      }),
      columnHelper.accessor('status', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="状态" />,
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.accessor('latestSeq', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="事件数" />,
        cell: (info) => <span>{info.getValue()} 条</span>,
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        cell: (info) => {
          const r = info.row.original;
          return (
            <div className="flex gap-1.5">
              <Button asChild variant="outline" size="sm">
                <Link to="/executions/$runId" params={{ runId: r.id }}>实时监控</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link to="/replay/$runId" params={{ runId: r.id }}>历史回放</Link>
              </Button>
            </div>
          );
        },
      }),
    ],
    [],
  );
}
