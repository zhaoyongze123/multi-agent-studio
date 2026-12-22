import { ChevronRight } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';

function resolveRouteCrumb(pathname: string): { group: string; page: string } {
  if (pathname === '/') return { group: '工作空间', page: '概览首页' };
  if (pathname.startsWith('/workspace')) return { group: '工作空间', page: '协作工作台' };
  if (pathname.startsWith('/inbox')) return { group: '工作空间', page: '待办中心' };
  if (pathname.startsWith('/applications')) return { group: '构建', page: '应用管理' };
  if (pathname.startsWith('/workflows')) return { group: '构建', page: '流程中心' };
  if (pathname.startsWith('/studio')) return { group: '构建', page: '流程设计器' };
  if (pathname.startsWith('/agents')) return { group: '应用与构建', page: 'Agent 目录' };
  if (pathname.startsWith('/executions/')) return { group: '运行与治理', page: '实时执行监控' };
  if (pathname.startsWith('/executions')) return { group: '运行与治理', page: '执行中心' };
  if (pathname.startsWith('/replay')) return { group: '运行与治理', page: '历史执行回放' };
  if (pathname.startsWith('/users')) return { group: '运行与治理', page: '用户与权限' };
  if (pathname.startsWith('/settings')) return { group: '运行与治理', page: '系统设置' };
  if (pathname.startsWith('/sandbox/agents')) return { group: 'Agent Sandbox', page: 'Agent 配置' };
  if (pathname.startsWith('/sandbox/models')) return { group: 'Agent Sandbox', page: '模型配置' };
  if (pathname.startsWith('/sandbox/skills')) return { group: 'Agent Sandbox', page: 'Skills' };
  if (pathname.startsWith('/sandbox/connectors')) return { group: 'Agent Sandbox', page: 'Connectors' };
  if (pathname.startsWith('/sandbox/playground')) return { group: 'Agent Sandbox', page: 'Playground' };
  return { group: '工作空间', page: 'Multi-Agent Studio' };
}

/**
 * 基于 shadcn-admin 的全局应用顶栏（SidebarTrigger + 路由面包屑）。
 */
export function Header() {
  const { pathname } = useLocation();
  const crumb = resolveRouteCrumb(pathname);

  return (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--background)] px-2.5 sm:px-4">
      <SidebarTrigger />
      <Separator orientation="vertical" className="mr-0.5 h-4 sm:mr-1" />
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <span className="hidden truncate text-[var(--muted-foreground)] sm:inline">
          {crumb.group}
        </span>
        <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)] sm:inline" />
        <span className="truncate font-medium text-[var(--foreground)]">{crumb.page}</span>
      </div>
    </header>
  );
}
