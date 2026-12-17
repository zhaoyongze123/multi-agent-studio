import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AppWindow,
  Bot,
  Inbox,
  LayoutDashboard,
  MessageSquareCode,
  Moon,
  Settings,
  Sparkles,
  Sun,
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
import { studioApi } from '@/lib/api';

interface AppSidebarProps {
  dark: boolean;
  onToggleDark: () => void;
}

const NAV_GROUPS = [
  {
    label: '工作空间',
    items: [
      { to: '/', label: '概览首页', icon: LayoutDashboard, end: true },
      { to: '/apps', label: '用户端门户', icon: Sparkles },
      { to: '/workspace', label: '协作工作台', icon: MessageSquareCode },
      { to: '/inbox', label: '待办中心', icon: Inbox, showPendingBadge: true },
    ],
  },
  {
    label: '构建',
    items: [
      { to: '/applications', label: '应用管理', icon: AppWindow },
      { to: '/workflows', label: '流程中心', icon: WorkflowIcon },
      { to: '/agents', label: 'Agent 资源库', icon: Bot },
    ],
  },
  {
    label: '运行',
    items: [
      { to: '/executions', label: '执行中心', icon: Activity },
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
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              type="button"
              onClick={onToggleDark}
              tooltip={dark ? '切换浅色模式' : '切换深色模式'}
            >
              {dark ? (
                <Sun className="h-4 w-4 shrink-0" />
              ) : (
                <Moon className="h-4 w-4 shrink-0" />
              )}
              {!collapsed && <span>{dark ? '切换浅色模式' : '切换深色模式'}</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
