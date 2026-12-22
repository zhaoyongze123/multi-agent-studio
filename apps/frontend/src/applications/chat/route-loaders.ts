/**
 * 用户端 Portal（Chat 应用）路由级动态加载与悬停预取。
 * 管理端路由统一由 applications/admin/route-manifest.ts 派生，不在此维护。
 */
export const portalRouteLoaders = {
  appsPortal: () => import('@/applications/chat/pages/AppsPortalPage.tsx'),
  appChat: () => import('@/applications/chat/pages/AppChatPage.tsx'),
} as const;

const prefetched = new Set<() => Promise<unknown>>();

export function prefetchPortalRoutePath(path: string): void {
  let loader: (() => Promise<unknown>) | undefined;
  if (path === '/apps') loader = portalRouteLoaders.appsPortal;
  else if (path.startsWith('/apps/')) loader = portalRouteLoaders.appChat;

  if (!loader || prefetched.has(loader)) return;
  prefetched.add(loader);
  void loader().catch(() => {
    prefetched.delete(loader);
  });
}
