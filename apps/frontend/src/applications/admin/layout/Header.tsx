import { ChevronRight } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { resolveAdminCrumb } from '../navigation';

/**
 * 基于 shadcn-admin 的全局应用顶栏（SidebarTrigger + 路由面包屑）。
 * 面包屑由 route-manifest 派生，禁止在此硬编码路由标题映射。
 */
export function Header() {
  const { pathname } = useLocation();
  const crumb = resolveAdminCrumb(pathname);

  return (
    <header
      data-testid="admin-header"
      className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--background)] px-2.5 sm:px-4"
    >
      <SidebarTrigger />
      <Separator orientation="vertical" className="mr-0.5 h-4 sm:mr-1" />
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <span className="hidden truncate text-[var(--muted-foreground)] sm:inline">
          {crumb.group}
        </span>
        <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)] sm:inline" />
        <span className="truncate font-medium text-[var(--foreground)]">{crumb.label}</span>
      </div>
    </header>
  );
}
