import type { ReactNode } from 'react';
import { Main } from '@/applications/admin/upstream/components/layout/main';

export interface AdminPageFrameProps {
  title: string;
  badge?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  fluid?: boolean;
  maxWidth?: '4xl' | '6xl' | 'full';
}

/**
 * 管理端资源页面通用外框：直接组合上游 shadcn-admin Main 与标题操作区结构（与 Users 页面一致），
 * 不包含独立页面状态或低代码 CRUD 逻辑，业务表格/表单/权限均由各领域模块自行持有。
 */
export function AdminPageFrame({
  title,
  badge,
  actions,
  children,
  fluid,
  maxWidth,
}: AdminPageFrameProps) {
  return (
    <div data-testid="admin-page-scroll" className="flex-1 overflow-auto pb-safe">
      <Main fluid={fluid ?? maxWidth === 'full'} className="flex flex-1 flex-col gap-4 sm:gap-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
            {badge}
          </div>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
        {children}
      </Main>
    </div>
  );
}
