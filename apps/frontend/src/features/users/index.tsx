import { ContentLayout } from '@/components/layout/ContentLayout';
import { UsersDialogs } from './components/UsersDialogs';
import { UsersPrimaryButtons } from './components/UsersPrimaryButtons';
import { UsersProvider } from './components/UsersProvider';
import { UsersTable } from './components/UsersTable';
import { useUsersQuery } from './queries';

/**
 * 用户与权限标准资源管理页面（shadcn-admin features/users 组织模式基准实现）。
 * 页面入口仅负责组装：数据查询、工具栏、表格与对话框由各自模块承担。
 */
export function UsersPage() {
  const usersQuery = useUsersQuery();

  return (
    <UsersProvider>
      <ContentLayout title="用户与权限" actions={<UsersPrimaryButtons />}>
        <UsersTable
          data={usersQuery.data?.users ?? []}
          isLoading={usersQuery.isLoading}
          error={usersQuery.error}
          onRetry={() => void usersQuery.refetch()}
        />
        <UsersDialogs />
      </ContentLayout>
    </UsersProvider>
  );
}
