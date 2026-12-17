import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  Inbox,
  LayoutDashboard,
  MessageSquareCode,
  Moon,
  Settings,
  Sun,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { studioApi } from '../../lib/api.ts';
import { cn } from '../../lib/utils.ts';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';

interface AppShellProps {
  dark: boolean;
  onToggleDark: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: '概览首页', icon: LayoutDashboard, end: true },
  { to: '/workspace', label: '协作工作台', icon: MessageSquareCode },
  { to: '/workflows', label: '流程中心', icon: WorkflowIcon },
  { to: '/executions', label: '执行中心', icon: Activity },
  { to: '/inbox', label: '待办中心', icon: Inbox, showPendingBadge: true },
  { to: '/agents', label: 'Agent 资源库', icon: Bot },
  { to: '/settings', label: '系统设置', icon: Settings },
];

export function AppShell({ dark, onToggleDark }: AppShellProps) {
  const tasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: () => studioApi.listHumanTasks(),
    refetchInterval: 5000,
  });

  const pendingCount = (tasksQuery.data?.tasks ?? []).filter((t) => t.status === 'pending').length;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <aside className="flex w-56 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--card)]">
        <div className="flex h-13 items-center justify-between border-b border-[var(--border)] px-4">
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <WorkflowIcon className="h-4 w-4 text-[var(--primary)]" />
            <span>Multi-Agent Studio</span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-2.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-testid={`nav-${item.to === '/' ? 'dashboard' : item.to.slice(1)}`}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                    isActive
                      ? 'bg-[var(--accent)] text-[var(--primary)]'
                      : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]',
                  )
                }
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.showPendingBadge && pendingCount > 0 && (
                  <Badge variant="warning">{pendingCount}</Badge>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border)] p-3">
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={onToggleDark}
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {dark ? '切换浅色模式' : '切换深色模式'}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}
