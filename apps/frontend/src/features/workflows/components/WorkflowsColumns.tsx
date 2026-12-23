import { useMemo } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Archive, History, MoreHorizontal, Play, RotateCcw, Trash2 } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { prefetchAdminRoute } from '@/applications/admin/navigation';
import { DataTableColumnHeader } from '@/applications/admin/upstream/components/data-table';
import type { DataTableColumnMeta } from '@/components/composite/DataTable';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { WorkflowRecord } from '@/lib/api';

const columnHelper = createColumnHelper<WorkflowRecord>();

interface WorkflowColumnActions {
  onShowVersions: (wf: WorkflowRecord) => void;
  onArchive: (wf: WorkflowRecord) => void;
  onRestore: (wf: WorkflowRecord) => void;
  onDelete: (wf: WorkflowRecord) => void;
}

/** 流程列表列定义：流程名称直达设计器，次要操作收敛到 DropdownMenu */
export function useWorkflowsColumns({
  onShowVersions,
  onArchive,
  onRestore,
  onDelete,
}: WorkflowColumnActions) {
  return useMemo(
    () => [
      columnHelper.accessor('name', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="流程名称" />,
        meta: { className: 'w-[280px] max-w-[280px]' } satisfies DataTableColumnMeta,
        cell: (info) => {
          const wf = info.row.original;
          return (
            <Link
              to="/studio/$workflowId"
              params={{ workflowId: wf.id }}
              onMouseEnter={() => prefetchAdminRoute(`/studio/${wf.id}`)}
              className="block truncate font-medium text-[var(--foreground)] hover:underline"
            >
              {info.getValue()}
            </Link>
          );
        },
      }),
      columnHelper.accessor('category', {
        header: '分类',
        meta: { className: 'w-[140px]' } satisfies DataTableColumnMeta,
        cell: (info) => <Badge>{info.getValue() || '通用'}</Badge>,
      }),
      columnHelper.accessor('status', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="状态" />,
        meta: { className: 'w-[120px]' } satisfies DataTableColumnMeta,
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        meta: { className: 'w-[130px] text-right', thClassName: 'text-right' } satisfies DataTableColumnMeta,
        cell: (info) => {
          const wf = info.row.original;
          return (
            <div className="flex items-center justify-end gap-1">
              <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs">
                <Link
                  to="/studio/$workflowId"
                  params={{ workflowId: wf.id }}
                  onMouseEnter={() => prefetchAdminRoute(`/studio/${wf.id}`)}
                >
                  设计器
                </Link>
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`更多操作：${wf.name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  {wf.publishedVersionId && wf.status !== 'archived' && (
                    <DropdownMenuItem asChild>
                      <Link to="/workspace" search={{ workflowId: wf.id }}>
                        <Play className="mr-2 h-3.5 w-3.5" />
                        运行
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => onShowVersions(wf)}>
                    <History className="mr-2 h-3.5 w-3.5" />
                    版本
                  </DropdownMenuItem>
                  {wf.status === 'published' && (
                    <DropdownMenuItem
                      data-testid={`archive-workflow-${wf.id}`}
                      onClick={() => onArchive(wf)}
                    >
                      <Archive className="mr-2 h-3.5 w-3.5" />
                      归档
                    </DropdownMenuItem>
                  )}
                  {wf.status === 'archived' && (
                    <DropdownMenuItem
                      data-testid={`restore-workflow-${wf.id}`}
                      onClick={() => onRestore(wf)}
                    >
                      <RotateCcw className="mr-2 h-3.5 w-3.5" />
                      恢复
                    </DropdownMenuItem>
                  )}
                  {wf.status !== 'published' && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        data-testid={`delete-workflow-${wf.id}`}
                        onClick={() => onDelete(wf)}
                        className="text-[var(--destructive)] focus:text-[var(--destructive)]"
                      >
                        <Trash2 className="mr-2 h-3.5 w-3.5" />
                        删除
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      }),
    ],
    [onShowVersions, onArchive, onRestore, onDelete],
  );
}
