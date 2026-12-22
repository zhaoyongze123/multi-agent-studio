import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AppWindow,
  BookOpen,
  Bot,
  Cpu,
  Inbox,
  LayoutDashboard,
  MessageSquareCode,
  Play,
  Plug,
  Settings,
  Users,
  Workflow as WorkflowIcon,
} from 'lucide-react';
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
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';
import { studioApi } from '@/lib/api';
import { MOTION_TRANSITION } from '@/lib/motion';
import { prefetchRoutePath } from '@/lib/route-loaders';
import { UserAccountMenu } from './UserAccountMenu.tsx';

interface AppSidebarProps {
  dark: boolean;
  onToggleDark: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  showPendingBadge?: boolean;
  adminOnly?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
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
      { to: '/agents', label: 'Agent 目录', icon: Bot },
      { to: '/models', label: '模型管理', icon: Cpu },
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

const SANDBOX_NAV_GROUP: NavGroup = {
  label: 'Agent Sandbox',
  items: [
    { to: '/sandbox/agents', label: 'Agent 配置', icon: Bot },
    { to: '/sandbox/models', label: '模型配置', icon: Cpu },
    { to: '/sandbox/skills', label: 'Skills', icon: BookOpen },
    { to: '/sandbox/connectors', label: 'Connectors', icon: Plug },
    { to: '/sandbox/playground', label: 'Playground', icon: Play },
  ],
};

/**
 * 基于 shadcn-admin + sidebar-07 的分组可折叠应用侧栏。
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
  const visibleGroups = sandboxEnabled ? [...NAV_GROUPS, SANDBOX_NAV_GROUP] : NAV_GROUPS;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 px-1.5 text-sm font-semibold tracking-tight">
          <WorkflowIcon className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          {!collapsed && <span className="truncate">Multi-Agent Studio</span>}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {visibleGroups.map((group) => (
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
                    const testId = `nav-${item.to === '/' ? 'dashboard' : item.to.slice(1).replace(/\//g, '-')}`;
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                          <NavLink
                            to={item.to}
                            end={item.end}
                            data-testid={testId}
                            onClick={() => {
                              if (isMobile) setOpenMobile(false);
                            }}
                            onMouseEnter={() => prefetchRoutePath(item.to)}
                            onFocus={() => prefetchRoutePath(item.to)}
                            className="relative"
                          >
                            <AnimatedBackgroundIndicator
                              active={active}
                              layoutGroupId="app-sidebar-active"
                              transition={MOTION_TRANSITION.layout}
                              className="rounded-md bg-[var(--sidebar-accent)]"
                            />
                            <Icon className="relative z-10 h-4 w-4 shrink-0" />
                            {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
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
