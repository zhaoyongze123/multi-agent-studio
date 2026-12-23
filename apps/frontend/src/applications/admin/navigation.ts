import { ADMIN_ROUTES, type AdminRouteAccess, type AdminRouteEntry } from './route-manifest';

export interface AdminNavItem {
  to: string;
  label: string;
  icon: AdminRouteEntry['icon'];
  end?: boolean;
  showPendingBadge?: boolean;
  testId: string;
  access: AdminRouteAccess;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export interface AdminNavCapabilities {
  canManageUsers: boolean;
  sandboxEnabled: boolean;
}

/** 去掉 query/hash，供路由匹配与预加载复用 */
export function normalizePathname(path: string): string {
  const pathname = path.split(/[?#]/, 1)[0];
  return pathname && pathname.length > 0 ? pathname : '/';
}

function matchRoutePattern(pattern: string, pathname: string): boolean {
  const normPattern = normalizePathname(pattern);
  const normPath = normalizePathname(pathname);
  if (normPattern === normPath) return true;
  const patternParts = normPattern.split('/').filter(Boolean);
  const pathParts = normPath.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) return false;
  return patternParts.every((part, idx) => part.startsWith(':') || part === pathParts[idx]);
}

/** 按唯一路由清单匹配当前路径（含动态参数路由） */
export function findAdminRoute(pathname: string): AdminRouteEntry | undefined {
  const normalized = normalizePathname(pathname);
  return ADMIN_ROUTES.find((route) => matchRoutePattern(route.path, normalized));
}

export interface AdminBreadcrumbItem {
  id: string;
  label: string;
  /** 真实可导航的上级路由路径；分组与当前页无 `to`，避免装饰性假链接 */
  to?: string;
}

function findAdminRouteById(id: string): AdminRouteEntry | undefined {
  return ADMIN_ROUTES.find((route) => route.id === id);
}

/**
 * 顶栏面包屑：由真实路由匹配 + 清单 parentId 链路派生（分组 → 上级列表 → 当前详情），
 * 仅真实存在的上级路由生成可点击链接，避免侧栏/顶栏各自硬编码导致漏项或假路径。
 */
export function resolveAdminBreadcrumbs(pathname: string): AdminBreadcrumbItem[] {
  const current = findAdminRoute(pathname);
  if (!current) return [{ id: 'fallback', label: 'Multi-Agent Studio' }];

  const chain: AdminRouteEntry[] = [];
  const seen = new Set<string>();
  let cursor: AdminRouteEntry | undefined = current;
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    chain.unshift(cursor);
    cursor = cursor.parentId ? findAdminRouteById(cursor.parentId) : undefined;
  }

  const root = chain[0]!;
  const items: AdminBreadcrumbItem[] = [
    { id: `group:${root.group}`, label: root.group },
    ...chain.map((route, index) => ({
      id: route.id,
      label: route.label,
      ...(index < chain.length - 1 ? { to: route.path } : {}),
    })),
  ];
  return items;
}

/** 详情/子路由的真实上级路由：无站内历史时返回导航的兜底目标 */
export function resolveAdminParent(pathname: string): AdminRouteEntry | undefined {
  const route = findAdminRoute(pathname);
  if (!route?.parentId) return undefined;
  return findAdminRouteById(route.parentId);
}

/** 侧栏导航分组：按清单顺序派生，并按账号权限与服务端能力过滤 */
export function getAdminNavGroups({
  canManageUsers,
  sandboxEnabled,
}: AdminNavCapabilities): AdminNavGroup[] {
  const groups: AdminNavGroup[] = [];
  for (const route of ADMIN_ROUTES) {
    if (!route.nav) continue;
    if (route.access === 'admin' && !canManageUsers) continue;
    if (route.access === 'sandbox' && !sandboxEnabled) continue;
    let group = groups.find((item) => item.label === route.group);
    if (!group) {
      group = { label: route.group, items: [] };
      groups.push(group);
    }
    group.items.push({
      to: route.path,
      label: route.label,
      icon: route.icon,
      end: route.nav.end,
      showPendingBadge: route.nav.showPendingBadge,
      testId: route.nav.testId,
      access: route.access,
    });
  }
  return groups;
}

const prefetched = new Set<string>();

/** 悬停/聚焦预加载：按路由条目缓存，避免动态参数路径重复触发同一 chunk */
export function prefetchAdminRoute(path: string): void {
  const route = findAdminRoute(path);
  if (!route || prefetched.has(route.id)) return;
  prefetched.add(route.id);
  void route.loader().catch(() => {
    prefetched.delete(route.id);
  });
}
