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
      <AdminPageFrame title="资源管理">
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
        title="当前部署未启用该资源管理能力"
        description="该资源管理入口仅在 Native 独立运行模式下可用；当前外部 Provider 未声明对应的配置能力。"
        backTo="/"
        backLabel="返回 Dashboard"
      />
    );
  }

  return <>{children}</>;
}
