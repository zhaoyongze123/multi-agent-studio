import { Outlet } from 'react-router-dom';
import { ForbiddenState } from '@/components/composite/ForbiddenState';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { AppSidebar } from './layout/AppSidebar';
import { Header } from './layout/Header';

interface AdminApplicationProps {
  dark: boolean;
  onToggleDark: () => void;
}

/**
 * 管理端应用壳唯一归属（Application-first Admin Architecture）：
 * 负责 Studio 访问守卫、shadcn-admin 风格侧栏 + 顶栏布局与内容区 Outlet。
 * 路由注册、菜单、面包屑、权限与预加载均派生自 route-manifest.ts。
 */
export function AdminApplication({ dark, onToggleDark }: AdminApplicationProps) {
  const { isLoading, canAccessStudio } = useCurrentUser();

  if (!isLoading && !canAccessStudio) {
    return (
      <div className="flex h-screen flex-col bg-[var(--background)]">
        <ForbiddenState />
      </div>
    );
  }

  return (
    <SidebarProvider>
      <AppSidebar dark={dark} onToggleDark={onToggleDark} />
      <SidebarInset>
        <Header />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
