import { useQuery } from '@tanstack/react-query';
import { Workflow as WorkflowIcon } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { AnimatedBackgroundIndicator } from '@/components/patterns/AnimatedBackgroundIndicator';
import { SlidingNumber } from '@/components/ui/upstream/motion-primitives/sliding-number';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { UserAccountMenu } from '@/components/layout/UserAccountMenu';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';
import { studioApi } from '@/lib/api';
import { MOTION_TRANSITION } from '@/lib/motion';
import { getAdminNavGroups, prefetchAdminRoute } from '../navigation';

interface AppSidebarProps {
  dark: boolean;
  onToggleDark: () => void;
}

/**
 * 基于 shadcn-admin + sidebar-07 的分组可折叠应用侧栏。
 * 菜单项、分组、权限与测试 id 均由 route-manifest 派生；
 * Agent Sandbox 菜单组严格由后端返回的 providerCapabilities.sandboxEnabled 控制。
 */
export function AppSidebar({ dark, onToggleDark }: AppSidebarProps) {
  const { pathname } = useLocation();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const { canManageUsers } = useCurrentUser();
  const { sandboxEnabled } = useProviderCapabilities();

  const tasksQuery = useQuery({
    queryKey: ['human-tasks', 'pending-summary'],
    queryFn: () => studioApi.listHumanTasks({ status: 'pending', summary: true }),
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const pendingCount = tasksQuery.data?.tasks.length ?? 0;
  const navGroups = getAdminNavGroups({ canManageUsers, sandboxEnabled });

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 px-1.5 text-sm font-semibold tracking-tight">
          <WorkflowIcon className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          {!collapsed && <span className="truncate">Multi-Agent Studio</span>}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {navGroups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.end
                    ? pathname === item.to
                    : pathname === item.to || pathname.startsWith(`${item.to}/`);
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <NavLink
                          to={item.to}
                          end={item.end}
                          data-testid={item.testId}
                          onClick={() => {
                            if (isMobile) setOpenMobile(false);
                          }}
                          onMouseEnter={() => prefetchAdminRoute(item.to)}
                          onFocus={() => prefetchAdminRoute(item.to)}
                          className="relative"
                        >
                          <AnimatedBackgroundIndicator
                            active={active}
                            layoutGroupId="app-sidebar-active"
                            transition={MOTION_TRANSITION.layout}
                            className="rounded-md bg-[var(--sidebar-accent)]"
                          />
                          <Icon className="relative z-10 h-4 w-4 shrink-0" />
                          {!collapsed && (
                            <span className="relative z-10 truncate">{item.label}</span>
                          )}
                          {item.showPendingBadge && pendingCount > 0 && (
                            <SidebarMenuBadge className="relative z-10 font-mono tabular-nums">
                              <SlidingNumber value={pendingCount} />
                            </SidebarMenuBadge>
                          )}
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <UserAccountMenu portal="studio" dark={dark} onToggleDark={onToggleDark} />
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
