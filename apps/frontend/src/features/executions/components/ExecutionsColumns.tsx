import { useMemo } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { Copy, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { DataTableColumnHeader } from '@/applications/admin/upstream/components/data-table';
import type { DataTableColumnMeta } from '@/components/composite/DataTable';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { RunRecord } from '@/lib/api';
import { formatMessageTime } from '@/lib/format-time';

const columnHelper = createColumnHelper<RunRecord>();

const ACTIVE_RUN_STATUSES = new Set([
  'pending',
  'queued',
  'running',
  'retrying',
  'waiting_human',
  'cancelling',
]);

function formatDuration(startedAt?: string | null, finishedAt?: string | null): string {
  if (!startedAt) return '—';
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return '—';
  if (!finishedAt) return '进行中';
  const end = Date.parse(finishedAt);
  if (Number.isNaN(end) || end < start) return '—';
  const ms = end - start;
  if (ms < 1000) return `${ms}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}m ${rem}s`;
}

/** 执行记录表格列定义：展示流程名称、状态、耗时、开始时间与按状态分流的操作 */
export function useExecutionsColumns(workflowNameMap: Map<string, string> = new Map()) {
  return useMemo(
    () => [
      columnHelper.accessor('workflowId', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="工作流" />,
        meta: { className: 'w-[240px] max-w-[240px]' } satisfies DataTableColumnMeta,
        cell: (info) => {
          const wfId = info.getValue();
          const name = workflowNameMap.get(wfId) ?? wfId;
          return <span className="block truncate font-medium text-[var(--foreground)]">{name}</span>;
        },
      }),
      columnHelper.accessor('status', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="状态" />,
        meta: { className: 'w-[120px]' } satisfies DataTableColumnMeta,
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.display({
        id: 'duration',
        header: '耗时',
        meta: { className: 'w-[100px] whitespace-nowrap font-mono text-xs' } satisfies DataTableColumnMeta,
        cell: (info) => (
          <span className="text-[var(--muted-foreground)]">
            {formatDuration(info.row.original.startedAt, info.row.original.finishedAt)}
          </span>
        ),
      }),
      columnHelper.accessor('startedAt', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="开始时间" />,
        meta: { className: 'w-[150px] whitespace-nowrap text-xs' } satisfies DataTableColumnMeta,
        cell: (info) => (
          <span className="text-[var(--muted-foreground)]">
            {info.getValue() ? formatMessageTime(info.getValue()) : '—'}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        meta: { className: 'w-[140px] text-right', thClassName: 'text-right' } satisfies DataTableColumnMeta,
        cell: (info) => {
          const r = info.row.original;
          const isActive = ACTIVE_RUN_STATUSES.has(r.status);
          return (
            <div className="flex items-center justify-end gap-1">
              <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs">
                {isActive ? (
                  <Link to="/executions/$runId" params={{ runId: r.id }} search={true}>
                    实时监控
                  </Link>
                ) : (
                  <Link to="/replay/$runId" params={{ runId: r.id }} search={true}>
                    历史回放
                  </Link>
                )}
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`更多操作：${r.id}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem asChild>
                    <Link
                      to={isActive ? '/replay/$runId' : '/executions/$runId'}
                      params={{ runId: r.id }}
                      search={true}
                    >
                      {isActive ? '历史回放' : '执行详情'}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      void navigator.clipboard?.writeText(r.id);
                      toast.success('已复制 Run ID');
                    }}
                  >
                    <Copy className="mr-2 h-3.5 w-3.5" />
                    复制 Run ID
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      }),
    ],
    [workflowNameMap],
  );
}
