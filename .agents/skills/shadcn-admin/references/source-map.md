# 上游源码与当前仓库映射

> 基准：`satnaing/shadcn-admin@de00d9aecf83d50a2aba9770fdf25c4811b39281` vs `multi-agent-studio@2b23464`

## 应用壳与通用页面映射

| 能力 | 上游真实文件 | 当前仓库对应实现 | 迁移策略与差异说明 |
|---|---|---|---|
| 全局应用装配 | `src/main.tsx` | `apps/frontend/src/App.tsx` | 上游使用 `QueryClientProvider` + `RouterProvider`；当前混合 Chat 与 Admin |
| 完整应用布局 | `src/components/layout/authenticated-layout.tsx` | `apps/frontend/src/applications/admin/AdminApplication.tsx` | 替换为上游 `AuthenticatedLayout`（`SearchProvider` + `LayoutProvider` + `SidebarProvider`） |
| 侧栏导航 | `src/components/layout/app-sidebar.tsx` + `nav-group.tsx` | `apps/frontend/src/applications/admin/layout/AppSidebar.tsx` | 替换为上游 `AppSidebar` + `NavGroup`，注入真实业务导航 |
| 用户菜单 | `src/components/layout/nav-user.tsx` + `profile-dropdown.tsx` | `UserAccountMenu`（现有） | 替换示例账号，接入真实登录会话与登出/角色信息 |
| 顶栏与全局搜索 | `src/components/layout/header.tsx` + `search.tsx` | `apps/frontend/src/applications/admin/layout/Header.tsx` | 替换为上游 `Header` + `Search`（命令面板接真实路由） |
| 内容主区 | `src/components/layout/main.tsx` | `ContentLayout` / 页面内容器 | 统一采用上游 `Main` 容器与响应式间距 |
| 路由与权限边界 | `src/routes/__root.tsx` + `src/routes/_authenticated/*` | `route-manifest.ts` + `AdminRouteGuard.tsx` | 评估迁移到 TanStack 文件路由，保留 `studio`/`admin`/`sandbox` 访问级别 |
| 表格子系统 | `src/components/data-table/{index,toolbar,pagination,column-header,faceted-filter,view-options,bulk-actions}.tsx` | `apps/frontend/src/components/composite/DataTable.tsx` | **关键差异**：当前 `DataTable` 支持 `serverPagination` 服务端分页，上游 `UsersTable` 默认客户端分页；必须保留服务端分页能力后再淘汰旧实现 |
| URL 表格状态 | `src/hooks/use-table-url-state.ts` | `apps/frontend/src/lib/data-table-url-state.ts` | 对比参数序列化与分页/筛选语义后统一收敛 |
| 用户管理全页 | `src/features/users/index.tsx` + `components/*` | `apps/frontend/src/features/users/*` | 优先迁移目标：保留现有 `api.ts`/`queries.ts`/`schema.ts` 接入上游全套组件与弹窗 |
| 系统设置全页 | `src/features/settings/*` | `apps/frontend/src/features/settings/index.tsx` | 迁移真实运行信息、模型/连接状态，剔除工程自述与模拟开关 |
| 概览仪表盘 | `src/features/dashboard/*` | `apps/frontend/src/features/dashboard/index.tsx` | 保留真实系统指标契约，删除上游静态演示数据（`recent-sales` 等） |

## 禁止盲目删除清单

在对应迁移 PR 通过真实浏览器 E2E 与等价功能验收前，不得删除以下能力：
1. `DataTable` 的 `serverPagination` 服务端分页、服务端排序与 URL 状态同步。
2. `AdminRouteGuard` 的 `studio` / `admin` / `sandbox` 权限校验与 `/api/system/status` 门控。
3. 既有路径兼容与 `/sandbox` 等历史重定向。
