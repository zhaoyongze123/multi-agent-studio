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

/** 顶栏面包屑：由路由清单派生，避免侧栏与顶栏各自维护导致漏项 */
export function resolveAdminCrumb(pathname: string): { group: string; label: string } {
  const route = findAdminRoute(pathname);
  if (route) return { group: route.group, label: route.label };
  return { group: '工作空间', label: 'Multi-Agent Studio' };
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
