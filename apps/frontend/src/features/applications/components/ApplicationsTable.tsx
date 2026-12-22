import type { ColumnDef } from '@tanstack/react-table';
import type { ApplicationDto } from '@studio/contracts';
import { DataTable } from '@/components/composite/DataTable';
import { cn } from '@/lib/utils';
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
        <div
          role="tablist"
          aria-label="应用状态筛选"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-0.5"
        >
          {STATUS_FILTER_OPTIONS.map((opt) => {
            const count =
              opt.value === 'all'
                ? allApplications.length
                : allApplications.filter((a) => a.status === opt.value).length;
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onStatusFilterChange(opt.value)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                )}
              >
                {opt.label}
                <span className="ml-1 tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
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
