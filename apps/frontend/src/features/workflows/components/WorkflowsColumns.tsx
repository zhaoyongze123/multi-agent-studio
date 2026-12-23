import { useMemo } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Archive, History, RotateCcw, Trash2 } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { prefetchAdminRoute } from '@/applications/admin/navigation';
import { DataTableColumnHeader } from '@/applications/admin/upstream/components/data-table';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { WorkflowRecord } from '@/lib/api';

const columnHelper = createColumnHelper<WorkflowRecord>();

interface WorkflowColumnActions {
  onShowVersions: (wf: WorkflowRecord) => void;
  onArchive: (wf: WorkflowRecord) => void;
  onRestore: (wf: WorkflowRecord) => void;
  onDelete: (wf: WorkflowRecord) => void;
}

/** 流程列表列定义：操作列按流程状态展示设计器、版本、运行、归档/恢复与删除入口 */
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
        cell: (info) => (
          <div>
            <div className="font-medium text-[var(--foreground)]">{info.getValue()}</div>
            <div className="max-w-md truncate text-[11px] text-[var(--muted-foreground)]">
              {info.row.original.description}
            </div>
          </div>
        ),
      }),
      columnHelper.accessor('category', {
        header: '分类',
        cell: (info) => <Badge>{info.getValue() || '通用'}</Badge>,
      }),
      columnHelper.accessor('status', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="状态" />,
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        cell: (info) => {
          const wf = info.row.original;
          return (
            <div className="flex items-center gap-1.5">
              <Button asChild variant="outline" size="sm">
                <Link
                  to="/studio/$workflowId" params={{ workflowId: wf.id }}
                  onMouseEnter={() => prefetchAdminRoute(`/studio/${wf.id}`)}
                >
                  设计器
                </Link>
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => onShowVersions(wf)}>
                <History className="h-3.5 w-3.5" /> 版本
              </Button>
              {wf.publishedVersionId && wf.status !== 'archived' && (
                <Button asChild size="sm">
                  <Link to="/workspace" search={{ workflowId: wf.id }}>运行</Link>
                </Button>
              )}
              {wf.status === 'published' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`archive-workflow-${wf.id}`}
                  onClick={() => onArchive(wf)}
                >
                  <Archive className="h-3.5 w-3.5" /> 归档
                </Button>
              )}
              {wf.status === 'archived' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`restore-workflow-${wf.id}`}
                  onClick={() => onRestore(wf)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 恢复
                </Button>
              )}
              {wf.status !== 'published' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`delete-workflow-${wf.id}`}
                  onClick={() => onDelete(wf)}
                  className="text-[var(--destructive)] hover:text-[var(--destructive)]"
                >
                  <Trash2 className="h-3.5 w-3.5" /> 删除
                </Button>
              )}
            </div>
          );
        },
      }),
    ],
    [onShowVersions, onArchive, onRestore, onDelete],
  );
}
