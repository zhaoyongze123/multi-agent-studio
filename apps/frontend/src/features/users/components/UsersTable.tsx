import type { UserDto } from '@studio/contracts';
import { DataTable } from '@/components/composite/DataTable';
import { USER_ROLE_LABELS } from '../schema';
import { useUsersColumns } from './UsersColumns';

const ROLE_OPTIONS = Object.entries(USER_ROLE_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const STATUS_OPTIONS = [
  { value: 'active', label: '正常' },
  { value: 'disabled', label: '已禁用' },
];

interface UsersTableProps {
  data: UserDto[];
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}

export function UsersTable({ data, isLoading, error, onRetry }: UsersTableProps) {
  const columns = useUsersColumns();
  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      searchable
      searchPlaceholder="搜索用户名或 ID..."
      enableColumnVisibility
      facetedFilters={[
        { columnId: 'role', title: '角色', options: ROLE_OPTIONS },
        { columnId: 'status', title: '状态', options: STATUS_OPTIONS },
      ]}
      emptyTitle="暂无用户记录"
      emptyDescription="点击右上角「新增用户」分配平台角色。"
    />
  );
}
