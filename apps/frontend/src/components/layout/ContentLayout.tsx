import type { ReactNode } from 'react';
import { Main } from '@/applications/admin/upstream/components/layout/main';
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
 * L4 Content Layout: 复用上游 shadcn-admin Main 容器，统一内容页外层滚动容器、间距与 PageHeader。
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
    <div className="flex-1 overflow-auto pb-safe">
      <Main
        fluid={maxWidth === 'full'}
        className={cn(
          'workspace-pane-enter space-y-4 sm:space-y-5',
          maxWidth !== 'full' && MAX_WIDTH_MAP[maxWidth],
          className,
        )}
      >
        <PageHeader title={title} badge={badge} actions={actions} />
        {children}
      </Main>
    </div>
  );
}
