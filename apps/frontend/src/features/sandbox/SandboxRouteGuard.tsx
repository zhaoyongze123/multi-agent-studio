import type { ReactNode } from 'react';
import { ForbiddenState } from '@/components/composite/ForbiddenState';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Skeleton } from '@/components/ui/skeleton';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';

/**
 * 服务端能力门控守卫：仅当后端 `/api/system/status` 声明 `sandboxEnabled: true` 时允许渲染 Sandbox 页面。
 */
export function SandboxRouteGuard({ children }: { children: ReactNode }) {
  const { isLoading, sandboxEnabled } = useProviderCapabilities();

  if (isLoading) {
    return (
      <AdminPageFrame title="Native Agent 管理">
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-48 w-full" />
        </div>
      </AdminPageFrame>
    );
  }

  if (!sandboxEnabled) {
    return (
      <ForbiddenState
        title="Native Agent 管理未启用"
        description="当前处于 Workbench 外部接入模式，Native Agent 管理页面与服务端接口已按能力声明隔离禁用。"
        backTo="/"
        backLabel="返回概览首页"
      />
    );
  }

  return <>{children}</>;
}
