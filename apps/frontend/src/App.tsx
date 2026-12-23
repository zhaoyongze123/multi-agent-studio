import { lazy, Suspense, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AdminRouterHost } from './applications/admin/router.tsx';
import { portalRouteLoaders } from './applications/chat/route-loaders.ts';
import { PortalShell } from './components/layout/PortalShell.tsx';
import { Skeleton } from './components/ui/skeleton.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';

const AppsPortalPage = lazy(() =>
  portalRouteLoaders.appsPortal().then((m) => ({ default: m.AppsPortalPage })),
);
const AppChatPage = lazy(() =>
  portalRouteLoaders.appChat().then((m) => ({ default: m.AppChatPage })),
);

function RouteLoadingFallback() {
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

function isChatPortalPathname(pathname: string): boolean {
  return pathname === '/apps' || pathname.startsWith('/apps/');
}

/**
 * 前端应用装配入口（ADR 0012 双宿主同源分区架构）：
 * - 用户端 Portal（Chat 子系统）：/apps*，冻结运行 React Router 7 + PortalShell + assistant-ui
 * - 管理端 Admin：其余路径运行原生 TanStack Router + satnaing/shadcn-admin 完整应用宿主
 */
export function App() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const toggleDark = () => setDark((d) => !d);
  const isChatPortal =
    typeof window !== 'undefined' && isChatPortalPathname(window.location.pathname);

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        {isChatPortal ? (
          <BrowserRouter>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                <Route element={<PortalShell dark={dark} onToggleDark={toggleDark} />}>
                  <Route path="/apps" element={<AppsPortalPage />} />
                  <Route path="/apps/:appId/chat" element={<AppChatPage />} />
                  <Route path="/apps/:appId/chat/:conversationId" element={<AppChatPage />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        ) : (
          <AdminRouterHost />
        )}
        <Toaster position="bottom-right" richColors closeButton />
      </TooltipProvider>
    </MotionConfig>
  );
}
