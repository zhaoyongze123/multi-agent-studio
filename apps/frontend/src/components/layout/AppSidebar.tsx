import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AppWindow,
  Bot,
  Inbox,
  LayoutDashboard,
  MessageSquareCode,
  Settings,
  Users,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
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
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { studioApi } from '@/lib/api';
import { UserAccountMenu } from './UserAccountMenu.tsx';

interface AppSidebarProps {
  dark: boolean;
  onToggleDark: () => void;
}

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
    end?: boolean;
    showPendingBadge?: boolean;
    adminOnly?: boolean;
  }>;
}> = [
  {
    label: '工作空间',
    items: [
      { to: '/', label: '概览首页', icon: LayoutDashboard, end: true },
      { to: '/inbox', label: '待办中心', icon: Inbox, showPendingBadge: true },
      { to: '/workspace', label: '流程测试台', icon: MessageSquareCode },
    ],
  },
  {
    label: '应用与构建',
    items: [
      { to: '/applications', label: '应用管理', icon: AppWindow },
      { to: '/workflows', label: '流程中心', icon: WorkflowIcon },
      { to: '/agents', label: 'Agent 资源库', icon: Bot },
    ],
  },
  {
    label: '运行与治理',
    items: [
      { to: '/executions', label: '执行中心', icon: Activity },
      { to: '/users', label: '用户与权限', icon: Users, adminOnly: true },
      { to: '/settings', label: '系统设置', icon: Settings },
    ],
  },
];

/**
 * 基于 shadcn-admin + sidebar-07 的分组可折叠应用侧栏。
 */
export function AppSidebar({ dark, onToggleDark }: AppSidebarProps) {
  const { pathname } = useLocation();
  const { state, isMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const { canManageUsers } = useCurrentUser();

  const tasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: () => studioApi.listHumanTasks(),
    refetchInterval: 5000,
  });

  const pendingCount = (tasksQuery.data?.tasks ?? []).filter((t) => t.status === 'pending').length;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 px-1.5 text-sm font-semibold tracking-tight">
          <WorkflowIcon className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          {!collapsed && <span className="truncate">Multi-Agent Studio</span>}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items
                  .filter((item) => !item.adminOnly || canManageUsers)
                  .map((item) => {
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
                          data-testid={`nav-${item.to === '/' ? 'dashboard' : item.to.slice(1)}`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                          {item.showPendingBadge && pendingCount > 0 && (
                            <SidebarMenuBadge>{pendingCount}</SidebarMenuBadge>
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
