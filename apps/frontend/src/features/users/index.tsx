import { Main } from '@/applications/admin/upstream/components/layout/main';
import { UsersDialogs } from './components/UsersDialogs';
import { UsersPrimaryButtons } from './components/UsersPrimaryButtons';
import { UsersProvider } from './components/UsersProvider';
import { UsersTable } from './components/UsersTable';
import { useUsersQuery } from './queries';

/**
 * 用户与权限完整模块（迁移自 satnaing/shadcn-admin@de00d9a:src/features/users/index.tsx）：
 * 使用上游 UsersProvider + Main + 标题操作区 + UsersTable（统一 DataTable 子系统 + TanStack Router URL State）+ UsersDialogs。
 */
export function UsersPage() {
  const usersQuery = useUsersQuery();

  return (
    <UsersProvider>
      <div className="flex-1 overflow-auto pb-safe">
        <Main className="flex flex-1 flex-col gap-4 sm:gap-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">用户与权限</h2>
            </div>
            <UsersPrimaryButtons />
          </div>
          <UsersTable
            data={usersQuery.data?.users ?? []}
            isLoading={usersQuery.isLoading}
            error={usersQuery.error}
            onRetry={() => void usersQuery.refetch()}
          />
        </Main>
      </div>
      <UsersDialogs />
    </UsersProvider>
  );
}
