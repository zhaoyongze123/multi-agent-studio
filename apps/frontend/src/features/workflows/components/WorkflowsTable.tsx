import { DataTable, type DataTableProps } from '@/components/composite/DataTable';
import type { WorkflowRecord } from '@/lib/api';

interface WorkflowsTableProps {
  data: WorkflowRecord[];
  columns: DataTableProps<WorkflowRecord>['columns'];
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}

/** 流程列表表格：统一承载搜索、状态筛选、列显隐与空态 */
export function WorkflowsTable({ data, columns, isLoading, error, onRetry }: WorkflowsTableProps) {
  return (
    <DataTable
      data={data}
      columns={columns}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      searchable
      searchPlaceholder="搜索流程..."
      enableColumnVisibility
      facetedFilters={[
        {
          columnId: 'status',
          title: '状态',
          options: [
            { label: '已发布', value: 'published' },
            { label: '草稿', value: 'draft' },
          ],
        },
      ]}
      emptyTitle="暂无业务流程"
      emptyDescription="点击右上角“新建流程”创建您的第一个多智能体协作流程。"
    />
  );
}
