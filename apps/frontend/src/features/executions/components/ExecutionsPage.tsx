import { useMemo } from 'react';
import { DataTable } from '@/components/composite/DataTable';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { useWorkflowsSummaryQuery } from '@/features/workflows/queries';
import { useRunsQuery } from '../queries';
import { useExecutionsColumns } from './ExecutionsColumns';

/** 执行中心列表页：仅负责组装查询、列定义与表格展示 */
export function ExecutionsPage() {
  const runsQuery = useRunsQuery();
  const workflowsQuery = useWorkflowsSummaryQuery();
  const workflowNameMap = useMemo(
    () => new Map((workflowsQuery.data?.workflows ?? []).map((wf) => [wf.id, wf.name])),
    [workflowsQuery.data?.workflows],
  );
  const columns = useExecutionsColumns(workflowNameMap);
  const data = runsQuery.data?.runs ?? [];

  return (
    <AdminPageFrame title="执行中心">
      <DataTable
        data={data}
        columns={columns}
        isLoading={runsQuery.isLoading}
        error={runsQuery.error}
        onRetry={() => void runsQuery.refetch()}
        searchable
        searchPlaceholder="按流程或 Run ID 筛选..."
        enableColumnVisibility
        facetedFilters={[
          {
            columnId: 'status',
            title: '执行状态',
            options: [
              { label: '执行中', value: 'running' },
              { label: '待人工', value: 'waiting_human' },
              { label: '已完成', value: 'completed' },
              { label: '已取消', value: 'cancelled' },
              { label: '失败', value: 'failed' },
            ],
          },
        ]}
        emptyTitle="暂无执行记录"
        emptyDescription="在协作工作台启动工作流后，运行记录将自动出现在这里。"
      />
    </AdminPageFrame>
  );
}
