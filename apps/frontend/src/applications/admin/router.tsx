import { createRouter, RouterProvider } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

export const adminRouter = createRouter({
  routeTree,
  defaultPreload: 'intent',
  // 复用 TanStack Router 原生滚动恢复：按完整 URL（含列表查询状态）记录滚动位置，
  // 使浏览器前进/后退与面包屑返回同一列表视图时都能恢复滚动位置。
  scrollRestoration: true,
  getScrollRestorationKey: (location) => location.href,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof adminRouter;
  }
}

export function AdminRouterHost() {
  return <RouterProvider router={adminRouter} />;
}
