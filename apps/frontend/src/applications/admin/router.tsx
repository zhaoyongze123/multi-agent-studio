import { Suspense, lazy } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  RouterProvider,
} from '@tanstack/react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { ADMIN_ROUTES } from './route-manifest';
import { AdminRouteGuard } from './routes/AdminRouteGuard';
import { AuthenticatedLayout } from './upstream/components/layout/authenticated-layout';
import { ThemeProvider } from './upstream/context/theme-provider';

const SettingsConnectivityPage = lazy(() =>
  import('@/features/settings/index.tsx').then((m) => ({
    default: m.SettingsConnectivitySection,
  })),
);
const SettingsRuntimePage = lazy(() =>
  import('@/features/settings/index.tsx').then((m) => ({
    default: m.SettingsRuntimeSection,
  })),
);

function AdminRouteLoadingFallback() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <Skeleton className="h-7 w-48" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/** 将 `/studio/:workflowId` 格式转为 TanStack Router 的 `/studio/$workflowId` */
function toTanStackPath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, '$$$1');
}

const rootRoute = createRootRoute({
  component: () => (
    <ThemeProvider defaultTheme="light">
      <Outlet />
    </ThemeProvider>
  ),
});

const authenticatedLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_authenticated',
  component: AuthenticatedLayout,
});

const adminChildRoutes = ADMIN_ROUTES.map((entry) => {
  const PageComponent = entry.Component;
  const route = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: toTanStackPath(entry.path),
    validateSearch: (search: Record<string, unknown>) => search,
    component: () => (
      <AdminRouteGuard access={entry.access}>
        <Suspense fallback={<AdminRouteLoadingFallback />}>
          <PageComponent />
        </Suspense>
      </AdminRouteGuard>
    ),
  });
  if (entry.id === 'settings') {
    const settingsIndexRoute = createRoute({
      getParentRoute: () => route,
      path: '/',
      component: () => (
        <Suspense fallback={<AdminRouteLoadingFallback />}>
          <SettingsConnectivityPage />
        </Suspense>
      ),
    });
    const settingsRuntimeRoute = createRoute({
      getParentRoute: () => route,
      path: '/runtime',
      component: () => (
        <Suspense fallback={<AdminRouteLoadingFallback />}>
          <SettingsRuntimePage />
        </Suspense>
      ),
    });
    return route.addChildren([settingsIndexRoute, settingsRuntimeRoute]);
  }
  return route;
});

const sandboxRedirectRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: '/sandbox',
  beforeLoad: () => {
    throw redirect({ to: '/sandbox/agents' as never });
  },
});

const routeTree = rootRoute.addChildren([
  authenticatedLayoutRoute.addChildren([...adminChildRoutes, sandboxRedirectRoute]),
]);

export const adminRouter = createRouter({
  routeTree,
  defaultPreload: 'intent',
});

export function AdminRouterHost() {
  return <RouterProvider router={adminRouter} />;
}
