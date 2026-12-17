import type { ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';

export interface WorkspaceLayoutProps {
  toolbar?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * L4 Workspace Layout: 统一工作空间容器（flex/min-h-0/overflow-hidden），支持可选顶部工具栏与多栏独立滚动。
 */
export function WorkspaceLayout({ toolbar, children, className }: WorkspaceLayoutProps) {
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      {toolbar}
      <div className="flex min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}
