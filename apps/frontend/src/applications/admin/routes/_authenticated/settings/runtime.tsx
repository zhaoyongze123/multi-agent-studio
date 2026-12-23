import { Suspense, lazy } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { AdminRouteGuard } from '../../AdminRouteGuard';
import { Skeleton } from '@/components/ui/skeleton';

const Page = lazy(() =>
  import('@/features/settings/index.tsx').then((m) => ({ default: m.SettingsRuntimeSection })),
);

function RouteFallback() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export const Route = createFileRoute('/_authenticated/settings/runtime')({
  validateSearch: (search: Record<string, unknown>) => search,
  component: () => (
    <AdminRouteGuard access="studio">
      <Suspense fallback={<RouteFallback />}>
        <Page />
      </Suspense>
    </AdminRouteGuard>
  ),
});
