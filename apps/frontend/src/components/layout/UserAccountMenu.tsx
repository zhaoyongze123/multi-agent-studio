import { useState } from 'react';
import {
  ArrowLeftRight,
  ChevronsUpDown,
  Moon,
  Settings2,
  Shield,
  Sun,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { UserRole } from '@studio/contracts';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { useCurrentUser } from '@/hooks/useCurrentUser';

const ROLE_LABELS: Record<UserRole, string> = {
  admin: '系统管理员',
  designer: '流程设计员',
  operator: '运行管理员',
  end_user: '业务用户',
};

export interface UserAccountMenuProps {
  portal: 'studio' | 'workspace';
  dark: boolean;
  onToggleDark: () => void;
}

/**
 * 共享左下角用户账号菜单（双端 App Shell 唯一身份与门户切换锚点）。
 */
export function UserAccountMenu({ portal, dark, onToggleDark }: UserAccountMenuProps) {
  const { state, isMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const { user, canAccessStudio } = useCurrentUser();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const displayName = user?.displayName ?? '加载中...';
  const roleLabel = user ? ROLE_LABELS[user.role] : '访客';
  const initials = displayName.slice(0, 1).toUpperCase();

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <SidebarMenuButton
                data-testid="user-account-menu-trigger"
                tooltip={`${displayName} · ${roleLabel}`}
                className="h-auto w-full justify-between py-1.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-semibold text-[var(--primary-foreground)]">
                    {initials}
                  </div>
                  {!collapsed && (
                    <div className="min-w-0 text-left">
                      <div className="truncate text-xs font-medium text-[var(--foreground)]">
                        {displayName}
                      </div>
                      <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                        {roleLabel}
                      </div>
                    </div>
                  )}
                </div>
                {!collapsed && (
                  <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                )}
              </SidebarMenuButton>
            </PopoverTrigger>

            <PopoverContent side="top" align="start" className="w-60 p-1.5">
              <div className="px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {displayName}
                  </span>
                  <Badge className="text-[10px]">
                    {roleLabel}
                  </Badge>
                </div>
                {user?.email && (
                  <div className="mt-0.5 truncate text-[11px] text-[var(--muted-foreground)]">
                    {user.email}
                  </div>
                )}
              </div>

              <Separator className="my-1" />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setProfileOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]"
              >
                <Settings2 className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                个人设置与偏好
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleDark();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]"
              >
                {dark ? (
                  <Sun className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                )}
                {dark ? '切换浅色模式' : '切换深色模式'}
              </button>

              {portal === 'studio' && (
                <>
                  <Separator className="my-1" />
                  <Link
                    to="/apps"
                    data-testid="switch-portal-link"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--accent)]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    进入用户端 Workspace
                  </Link>
                </>
              )}

              {portal === 'workspace' && canAccessStudio && (
                <>
                  <Separator className="my-1" />
                  <Link
                    to="/"
                    data-testid="switch-portal-link"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--accent)]"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    进入管理端 Studio
                  </Link>
                </>
              )}
            </PopoverContent>
          </Popover>
        </SidebarMenuItem>
      </SidebarMenu>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>个人设置与偏好</DialogTitle>
            <DialogDescription>当前工作空间账号与权限信息</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <span className="text-[var(--muted-foreground)]">用户标识</span>
              <span className="font-mono text-[var(--foreground)]">{user?.id ?? '-'}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <span className="text-[var(--muted-foreground)]">显示名称</span>
              <span className="text-[var(--foreground)]">{displayName}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <span className="text-[var(--muted-foreground)]">当前角色</span>
              <Badge>{roleLabel}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted-foreground)]">界面主题</span>
              <button
                type="button"
                onClick={onToggleDark}
                className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs hover:bg-[var(--accent)]"
              >
                {dark ? '深色模式' : '浅色模式'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
