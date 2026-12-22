import type { ReactNode } from 'react';
import { ForbiddenState } from '@/components/composite/ForbiddenState';
import { SandboxRouteGuard } from '@/features/sandbox/SandboxRouteGuard';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { AdminRouteAccess } from '../route-manifest';

/**
 * 管理端路由级守卫：按路由清单声明的 access 执行管理员角色与 Sandbox 服务端能力校验。
 * studio 级别由 AdminApplication 应用壳统一守卫，不在此重复判断。
 */
export function AdminRouteGuard({
  access,
  children,
}: {
  access: AdminRouteAccess;
  children: ReactNode;
}) {
  const { isLoading, canManageUsers } = useCurrentUser();

  if (access === 'admin' && !isLoading && !canManageUsers) {
    return (
      <ForbiddenState
        title="403 · 仅系统管理员可访问"
        description="用户与权限管理仅限系统管理员（admin）操作。"
        backTo="/"
        backLabel="返回概览首页"
      />
    );
  }

  if (access === 'sandbox') {
    return <SandboxRouteGuard>{children}</SandboxRouteGuard>;
  }

  return <>{children}</>;
}
