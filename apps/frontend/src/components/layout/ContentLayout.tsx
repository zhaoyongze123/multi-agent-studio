import type { ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';
import { PageHeader, type PageHeaderProps } from '../composite/PageHeader.tsx';

export interface ContentLayoutProps extends PageHeaderProps {
  children: ReactNode;
  maxWidth?: '4xl' | '6xl' | 'full';
  className?: string;
}

const MAX_WIDTH_MAP = {
  '4xl': 'max-w-4xl',
  '6xl': 'max-w-6xl',
  full: 'max-w-none',
};

/**
 * L4 Content Layout: 统一内容页外层滚动容器、唯一间距所有者与 PageHeader。
 */
export function ContentLayout({
  title,
  badge,
  actions,
  children,
  maxWidth = '6xl',
  className,
}: ContentLayoutProps) {
  return (
    <div className="flex-1 overflow-auto p-3 pb-safe sm:p-5 md:p-6">
      <div className={cn('workspace-pane-enter mx-auto space-y-4 sm:space-y-5', MAX_WIDTH_MAP[maxWidth], className)}>
        <PageHeader title={title} badge={badge} actions={actions} />
        {children}
      </div>
    </div>
  );
}
