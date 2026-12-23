import type { ColumnDef } from '@tanstack/react-table';
import type { ApplicationDto } from '@studio/contracts';
import { DataTable } from '@/components/composite/DataTable';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { STATUS_FILTER_OPTIONS, type StatusFilter } from '../schema';

interface ApplicationsTableProps {
  columns: Array<ColumnDef<ApplicationDto>>;
  data: ApplicationDto[];
  allApplications: ApplicationDto[];
  statusFilter: StatusFilter;
  onStatusFilterChange: (filter: StatusFilter) => void;
}

/** 应用列表区：生命周期状态筛选条 + 统一 DataTable */
export function ApplicationsTable({
  columns,
  data,
  allApplications,
  statusFilter,
  onStatusFilterChange,
}: ApplicationsTableProps) {
  return (
    <>
      {/* Lifecycle Status Filter Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={2}
          aria-label="应用状态筛选"
          value={statusFilter}
          onValueChange={(value) => {
            if (value) onStatusFilterChange(value as StatusFilter);
          }}
        >
          {STATUS_FILTER_OPTIONS.map((opt) => {
            const count =
              opt.value === 'all'
                ? allApplications.length
                : allApplications.filter((a) => a.status === opt.value).length;
            return (
              <ToggleGroupItem key={opt.value} value={opt.value}>
                {opt.label}
                <span className="ml-1 tabular-nums opacity-70">{count}</span>
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </div>

      <DataTable
        columns={columns}
        data={data}
        searchable
        searchPlaceholder="搜索应用名称、简介或分类..."
        emptyTitle="暂无匹配的应用"
        emptyDescription="点击右上角「新建应用」创建草稿并配置主 Agent、工作流能力与对话体验。"
      />
    </>
  );
}
