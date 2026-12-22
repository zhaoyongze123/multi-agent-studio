import { Navigate, Route } from 'react-router-dom';
import { ADMIN_ROUTES } from '../route-manifest';
import { AdminRouteGuard } from './AdminRouteGuard';

/**
 * 由唯一路由清单派生管理端 <Route> 元素，由 App.tsx 的 <Routes> 直接消费。
 * 保留 `/sandbox` → `/sandbox/agents` 兼容重定向与未知路径回首页行为。
 */
export function renderAdminRouteElements() {
  return [
    ...ADMIN_ROUTES.map((route) => {
      const Page = route.Component;
      return (
        <Route
          key={route.id}
          path={route.path}
          element={
            <AdminRouteGuard access={route.access}>
              <Page />
            </AdminRouteGuard>
          }
        />
      );
    }),
    <Route
      key="sandbox-index"
      path="/sandbox"
      element={<Navigate to="/sandbox/agents" replace />}
    />,
    <Route key="admin-fallback" path="*" element={<Navigate to="/" replace />} />,
  ];
}
