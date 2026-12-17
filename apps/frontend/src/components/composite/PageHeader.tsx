import type { ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';

export interface PageHeaderProps {
  title: string;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * L3 PageHeader: 统一内容页标题、状态标签与主操作区（不加多余解释性小字）。
 */
export function PageHeader({ title, badge, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <div className="flex items-center gap-2.5">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">{title}</h1>
        {badge}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
