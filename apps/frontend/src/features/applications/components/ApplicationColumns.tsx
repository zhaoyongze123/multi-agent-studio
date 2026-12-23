import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ExternalLink, Pencil } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import type { ApplicationDto } from '@studio/contracts';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import type { AgentItem } from '@/lib/api';

interface UseApplicationColumnsOptions {
  agentMap: Map<string, AgentItem>;
  workflowNameMap: Map<string, string>;
  agentsLoaded: boolean;
  onEdit: (app: ApplicationDto) => void;
}

/** 应用列表列定义：主 Agent 与工作流名称依赖目录查询结果做展示映射 */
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
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="flex min-w-0 items-center gap-3">
              <ResourceAvatar avatar={app.avatar} name={app.name} fallbackIcon="layers" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-[var(--foreground)]">{app.name}</span>
                  {app.category && (
                    <span className="hidden shrink-0 text-[11px] text-[var(--muted-foreground)] sm:inline">
                      {app.category}
                    </span>
                  )}
                </div>
                <div className="truncate text-xs text-[var(--muted-foreground)]">
                  {app.summary || app.description || '-'}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'mainAgentId',
        header: '主 Agent',
        cell: ({ row }) => {
          const id = row.original.mainAgentId;
          const ag = id ? agentMap.get(id) : undefined;
          return id ? (
            <div className="flex items-center gap-2 text-xs">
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
        header: '工作流能力',
        cell: ({ row }) => {
          const ids = Array.from(
            new Set([row.original.workflowId, ...(row.original.boundWorkflowIds ?? [])]),
          );
          const primaryName =
            workflowNameMap.get(row.original.workflowId) ?? row.original.workflowId;
          const extraCount = Math.max(0, ids.length - 1);
          return (
            <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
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
        header: '生命周期与版本',
        cell: ({ row }) => {
          const app = row.original;
          const ver = app.publishedAppVersion ?? app.currentVersion ?? 1;
          return (
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={app.status} />
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">v{ver}</span>
              {app.hasUnpublishedChanges && (
                <span className="text-[11px] font-medium text-[var(--warning)]">有未发布草稿</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: '操作',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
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
            <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
              <a href={`/apps/${row.original.id}/chat`}>
                试聊 / 打开
                <ExternalLink className="h-3 w-3" />
              </a>
            </Button>
            <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
              <Link to="/executions">运行记录</Link>
            </Button>
          </div>
        ),
      },
    ],
    [agentMap, workflowNameMap, agentsLoaded, onEdit],
  );
}
