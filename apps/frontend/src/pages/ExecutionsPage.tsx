import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Link } from 'react-router-dom';
import { DataTableColumnHeader } from '../components/blocks/data-table/DataTableColumnHeader.tsx';
import { DataTable } from '../components/composite/DataTable.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { studioApi, type RunRecord } from '../lib/api.ts';

const columnHelper = createColumnHelper<RunRecord>();

export function ExecutionsPage() {
  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: studioApi.listRuns,
    refetchInterval: (query) => {
      const hasActive = (query.state.data?.runs ?? []).some(
        (r) => r.status === 'pending' || r.status === 'running' || r.status === 'waiting_human',
      );
      return hasActive ? 3_000 : 15_000;
    },
    refetchIntervalInBackground: false,
  });

  const data = runsQuery.data?.runs ?? [];

  const columns = useMemo(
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
                <Link to={`/executions/${r.id}`}>实时监控</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link to={`/replay/${r.id}`}>历史回放</Link>
              </Button>
            </div>
          );
        },
      }),
    ],
    [],
  );

  return (
    <ContentLayout title="执行中心">
      <DataTable
        data={data}
        columns={columns}
        isLoading={runsQuery.isLoading}
        error={runsQuery.error}
        onRetry={() => void runsQuery.refetch()}
        searchable
        searchPlaceholder="按 Run ID 或流程 ID 筛选..."
        enableColumnVisibility
        facetedFilters={[
          {
            columnId: 'status',
            title: '执行状态',
            options: [
              { label: '执行中', value: 'running' },
              { label: '待人工', value: 'waiting_human' },
              { label: '已完成', value: 'completed' },
              { label: '失败', value: 'failed' },
            ],
          },
        ]}
        emptyTitle="暂无执行记录"
        emptyDescription="在协作工作台启动工作流后，运行记录将自动出现在这里。"
      />
    </ContentLayout>
  );
}
