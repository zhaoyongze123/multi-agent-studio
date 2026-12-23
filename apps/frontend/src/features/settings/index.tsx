import { Outlet } from '@tanstack/react-router';
import { RefreshCw, Server, ShieldCheck } from 'lucide-react';
import { AdminBackButton } from '@/applications/admin/components/AdminBackButton';
import { Main } from '@/applications/admin/upstream/components/layout/main';
import { ContentSection } from '@/applications/admin/upstream/features/settings/components/content-section';
import { SidebarNav } from '@/applications/admin/upstream/features/settings/components/sidebar-nav';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ConnectivitySection } from './components/ConnectivitySection';
import { RuntimeSection } from './components/RuntimeSection';
import { useSystemStatusQuery } from './queries';

const sidebarNavItems = [
  {
    title: '通用设置',
    href: '/settings',
    icon: <Server size={18} />,
  },
  {
    title: '平台接入',
    href: '/settings/runtime',
    icon: <ShieldCheck size={18} />,
  },
];

/**
 * 完整迁移自 satnaing/shadcn-admin@de00d9a:src/features/settings/index.tsx：
 * 由 TanStack Router 嵌套路由 + 上游 SidebarNav 驱动二级导航，不使用局部 useState 切换。
 */
export function SettingsPage() {
  const statusQuery = useSystemStatusQuery();

  return (
    <div className="flex-1 overflow-auto pb-safe">
      <Main fixed>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-0.5">
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">系统设置</h1>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void statusQuery.refetch()}
            disabled={statusQuery.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${statusQuery.isFetching ? 'animate-spin' : ''}`} />
            刷新检测
          </Button>
        </div>
        <Separator className="my-4 lg:my-6" />
        <div className="flex flex-1 flex-col space-y-2 overflow-hidden md:space-y-2 lg:flex-row lg:space-y-0 lg:space-x-12">
          <aside className="top-0 lg:sticky lg:w-1/5">
            <SidebarNav items={sidebarNavItems} />
          </aside>
          <div className="flex w-full flex-col gap-2 overflow-y-hidden p-1">
            <div className="flex shrink-0">
              <AdminBackButton />
            </div>
            <Outlet />
          </div>
        </div>
      </Main>
    </div>
  );
}

export function SettingsConnectivitySection() {
  const statusQuery = useSystemStatusQuery();
  return (
    <ContentSection title="通用设置" desc="检查数据库、执行引擎与外部连接器实时状态">
      <ConnectivitySection statusQuery={statusQuery} />
    </ContentSection>
  );
}

export function SettingsRuntimeSection() {
  const statusQuery = useSystemStatusQuery();
  return (
    <ContentSection
      title="平台接入"
      desc="查看当前 Provider 接入模式、运行能力与部署边界（Provider 新增接入仍需后端 Adapter 实现）"
    >
      <RuntimeSection statusQuery={statusQuery} />
    </ContentSection>
  );
}
