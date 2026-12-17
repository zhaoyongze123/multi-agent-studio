import { Bot, LayoutDashboard, Moon, Sun } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { Button } from '@/components/ui/button';

interface PortalShellProps {
  dark: boolean;
  onToggleDark: () => void;
}

/**
 * 用户端门户布局：面向普通业务用户的简洁顶栏与全高工作区容器。
 */
export function PortalShell({ dark, onToggleDark }: PortalShellProps) {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4">
        <div className="flex items-center gap-4">
          <Link
            to="/apps"
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--foreground)]"
          >
            <Bot className="h-4 w-4 text-[var(--primary)]" />
            <span>Multi-Agent 应用中心</span>
          </Link>
          <Link
            to="/apps"
            className="text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
          >
            应用广场
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleDark}
            aria-label={dark ? '切换浅色主题' : '切换深色主题'}
            className="h-8 w-8"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <Link to="/">
              <LayoutDashboard className="h-3.5 w-3.5" />
              管理端
            </Link>
          </Button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
