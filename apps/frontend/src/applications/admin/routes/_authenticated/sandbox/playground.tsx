import { Suspense, lazy } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { AdminRouteGuard } from '../../AdminRouteGuard';
import { Skeleton } from '@/components/ui/skeleton';

const Page = lazy(() =>
  import('@/features/sandbox/playground/index.tsx').then((m) => ({ default: m.SandboxPlaygroundPage })),
);

function RouteFallback() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export const Route = createFileRoute('/_authenticated/sandbox/playground')({
  validateSearch: (search: Record<string, unknown>) => search,
  component: () => (
    <AdminRouteGuard access="sandbox">
      <Suspense fallback={<RouteFallback />}>
        <Page />
      </Suspense>
    </AdminRouteGuard>
  ),
});
