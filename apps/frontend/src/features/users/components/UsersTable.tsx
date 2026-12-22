import type { UserDto } from '@studio/contracts';
import { DataTable } from '@/components/composite/DataTable';
import { useUsersColumns } from './UsersColumns';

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
      emptyTitle="暂无用户记录"
      emptyDescription="点击右上角「新增用户」分配平台角色。"
    />
  );
}
