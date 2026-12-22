import { lazy, Suspense, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AdminApplication } from './applications/admin/AdminApplication.tsx';
import { renderAdminRouteElements } from './applications/admin/routes/admin-route-elements.tsx';
import { PortalShell } from './components/layout/PortalShell.tsx';
import { Skeleton } from './components/ui/skeleton.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import { portalRouteLoaders } from './applications/chat/route-loaders.ts';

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

/**
 * 前端应用装配入口：仅负责全局 Provider 与两大逻辑子系统路由装配。
 * - 用户端 Portal（Chat 子系统）：/apps*，由 PortalShell + assistant-ui 承担
 * - 管理端 Admin（AdminApplication）：路由、菜单、面包屑、权限与预加载统一派生自 applications/admin/route-manifest.ts
 */
export function App() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const toggleDark = () => setDark((d) => !d);

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route element={<PortalShell dark={dark} onToggleDark={toggleDark} />}>
                <Route path="/apps" element={<AppsPortalPage />} />
                <Route path="/apps/:appId/chat" element={<AppChatPage />} />
                <Route path="/apps/:appId/chat/:conversationId" element={<AppChatPage />} />
              </Route>
              <Route element={<AdminApplication dark={dark} onToggleDark={toggleDark} />}>
                {renderAdminRouteElements()}
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster position="bottom-right" richColors closeButton />
      </TooltipProvider>
    </MotionConfig>
  );
}
