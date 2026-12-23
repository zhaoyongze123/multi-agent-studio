import { createRouter, RouterProvider } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

export const adminRouter = createRouter({
  routeTree,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof adminRouter;
  }
}

export function AdminRouterHost() {
  return <RouterProvider router={adminRouter} />;
}
