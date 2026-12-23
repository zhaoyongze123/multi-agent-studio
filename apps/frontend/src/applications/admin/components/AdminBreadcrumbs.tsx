import { Fragment } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import type { AdminBreadcrumbItem } from '../navigation';

export interface AdminBreadcrumbsProps {
  items: AdminBreadcrumbItem[];
}

/**
 * 管理端统一层级面包屑：直接渲染 navigation 派生的真实路径。
 * 上级链接透传当前列表查询状态（search: true），保证点击上级返回时恢复筛选/搜索/分页。
 */
export function AdminBreadcrumbs({ items }: AdminBreadcrumbsProps) {
  return (
    <Breadcrumb data-testid="admin-breadcrumb" className="min-w-0">
      <BreadcrumbList className="flex-nowrap gap-1 text-xs sm:gap-1.5">
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1;
          const isGroup = !item.to && !isCurrent;
          return (
            <Fragment key={item.id}>
              {index > 0 && (
                <BreadcrumbSeparator
                  className={
                    isGroup || items[index - 1]?.id.startsWith('group:')
                      ? 'hidden sm:block'
                      : undefined
                  }
                />
              )}
              <BreadcrumbItem className={isGroup ? 'hidden min-w-0 sm:inline-flex' : 'min-w-0'}>
                {item.to ? (
                  <BreadcrumbLink asChild className="truncate">
                    <Link to={item.to as never} search={true}>
                      {item.label}
                    </Link>
                  </BreadcrumbLink>
                ) : isCurrent ? (
                  <BreadcrumbPage className="truncate font-medium">{item.label}</BreadcrumbPage>
                ) : (
                  <span className="truncate text-muted-foreground">{item.label}</span>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
