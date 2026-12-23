import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ExternalLink, History, MoreHorizontal, Pencil } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import type { ApplicationDto } from '@studio/contracts';
import type { DataTableColumnMeta } from '@/components/composite/DataTable';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { AgentItem } from '@/lib/api';

interface UseApplicationColumnsOptions {
  agentMap: Map<string, AgentItem>;
  workflowNameMap: Map<string, string>;
  agentsLoaded: boolean;
  onEdit: (app: ApplicationDto) => void;
}

/** 应用列表列定义：约束列宽并收敛行操作，避免长文本挤出状态与操作列 */
export function useApplicationColumns({
  agentMap,
  workflowNameMap,
  agentsLoaded,
  onEdit,
}: UseApplicationColumnsOptions): Array<ColumnDef<ApplicationDto>> {
  return useMemo<Array<ColumnDef<ApplicationDto>>>(
    () => [
      {
        accessorKey: 'name',
        header: '应用',
        meta: { className: 'w-[240px] max-w-[240px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="flex min-w-0 items-center gap-3">
              <ResourceAvatar avatar={app.avatar} name={app.name} fallbackIcon="layers" size="md" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-[var(--foreground)]">{app.name}</div>
                {app.category && (
                  <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                    {app.category}
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'mainAgentId',
        header: '主 Agent',
        meta: { className: 'w-[180px] max-w-[180px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const id = row.original.mainAgentId;
          const ag = id ? agentMap.get(id) : undefined;
          return id ? (
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <ResourceAvatar
                avatar={ag?.avatar}
                name={ag?.name ?? id}
                fallbackIcon="sparkles"
                size="xs"
              />
              <span className="truncate font-medium text-[var(--foreground)]">
                {ag?.name ?? id}
              </span>
              {!ag && agentsLoaded && (
                <span className="shrink-0 text-[10px] text-[var(--destructive)]">引用失效</span>
              )}
            </div>
          ) : (
            <span className="text-xs text-[var(--muted-foreground)]">默认应用主对话</span>
          );
        },
      },
      {
        accessorKey: 'workflowId',
        header: '关联流程',
        meta: { className: 'w-[180px] max-w-[180px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const ids = Array.from(
            new Set([row.original.workflowId, ...(row.original.boundWorkflowIds ?? [])]),
          );
          const primaryName =
            workflowNameMap.get(row.original.workflowId) ?? row.original.workflowId;
          const extraCount = Math.max(0, ids.length - 1);
          return (
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <span className="truncate">{primaryName}</span>
              {extraCount > 0 && (
                <span className="shrink-0 font-mono text-[11px] text-[var(--foreground)]">
                  +{extraCount}
                </span>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'status',
        header: '发布状态',
        meta: { className: 'w-[150px] whitespace-nowrap' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const app = row.original;
          const ver = app.publishedAppVersion ?? app.currentVersion ?? 1;
          return (
            <div className="flex items-center gap-2">
              <StatusBadge status={app.status} />
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">v{ver}</span>
              {app.hasUnpublishedChanges && (
                <span className="text-[10px] font-medium text-[var(--warning)]">草稿</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: '操作',
        meta: { className: 'w-[120px] text-right', thClassName: 'text-right' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`edit-app-${row.original.id}`}
              onClick={() => onEdit(row.original)}
              className="h-7 gap-1 px-2 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" />
              配置
            </Button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`更多操作：${row.original.name}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem asChild>
                  <a href={`/apps/${row.original.id}/chat`}>
                    <ExternalLink className="mr-2 h-3.5 w-3.5" />
                    试聊 / 打开
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/executions">
                    <History className="mr-2 h-3.5 w-3.5" />
                    执行中心
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [agentMap, workflowNameMap, agentsLoaded, onEdit],
  );
}
