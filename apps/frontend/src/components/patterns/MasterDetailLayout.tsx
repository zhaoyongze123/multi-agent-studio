import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface MasterDetailLayoutProps {
  master: ReactNode;
  detail: ReactNode;
  className?: string;
}

/**
 * L4 Master-Detail Pattern: 左侧任务/资源列表 + 右侧独立详情与操作区。
 */
export function MasterDetailLayout({ master, detail, className }: MasterDetailLayoutProps) {
  return (
    <div
      className={cn(
        'grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]',
        className,
      )}
    >
      <div className="flex min-h-0 flex-col overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
        {master}
      </div>
      <div className="flex min-h-0 flex-col overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        {detail}
      </div>
    </div>
  );
}
