# shadcn-admin 上游来源、基准验证与生产调用链

> 职责：记录管理端完整应用宿主所复用的 `satnaing/shadcn-admin` 精确版本、独立构建实测结论与完整的 `上游源码 → 本地文件 → 生产调用入口` 映射。

## 锁定基线

| 项 | 锁定值 |
|---|---|
| 上游仓库 | `https://github.com/satnaing/shadcn-admin` |
| 版本标签 | `v2.2.1` |
| 精确 Commit SHA | `de00d9aecf83d50a2aba9770fdf25c4811b39281` |
| 许可证 | MIT |
| 独立基准构建 | `pnpm install --no-frozen-lockfile && pnpm build`（Vite 构建 461ms 通过） |
| 管理端路由依赖 | `@tanstack/react-router`（已在 `apps/frontend/package.json` 锁定安装） |

## 上游源码 → 本地文件 → 生产调用入口（完整证据链）

| 能力域 | 上游源码（`de00d9aecf83d50a2aba9770fdf25c4811b39281`） | 本地文件（`apps/frontend/src/`） | 生产调用入口 |
|---|---|---|---|
| 根路由与布局壳 | `src/components/layout/authenticated-layout.tsx` | `applications/admin/upstream/components/layout/authenticated-layout.tsx` | `App.tsx` → `AdminRouterHost`（`applications/admin/router.tsx`） |
| 主题与布局上下文 | `src/context/{theme,layout,search}-provider.tsx` + `src/lib/cookies.ts` | `applications/admin/upstream/context/*` + `upstream/lib/cookies.ts` | `router.tsx`（`ThemeProvider`）→ `authenticated-layout.tsx`（`SearchProvider` / `LayoutProvider`） |
| 侧栏与导航分组 | `src/components/layout/{app-sidebar,nav-group,types}.tsx` | `applications/admin/upstream/components/layout/{app-sidebar,nav-group,types}.tsx` | `authenticated-layout.tsx` → `AppSidebar`（派生自 `route-manifest.ts`） |
| 顶栏、搜索与主题切换 | `src/components/layout/header.tsx` + `src/components/{search,command-menu,theme-switch,skip-to-main}.tsx` | `applications/admin/upstream/components/{layout/header,search,command-menu,theme-switch,skip-to-main}.tsx` | `authenticated-layout.tsx` → `Header` + `Search`（⌘K）+ `ThemeSwitch` |
| 主内容区容器 | `src/components/layout/main.tsx` | `applications/admin/upstream/components/layout/main.tsx` | `components/layout/ContentLayout.tsx` → 全部管理端资源与概览页面 |
| 表格子系统 | `src/components/data-table/{column-header,faceted-filter,view-options,index}.tsx` | `applications/admin/upstream/components/data-table/*` | `DataTableToolbar.tsx` → `DataTable.tsx` → `UsersTable` / `WorkflowsTable` / `ExecutionsTable`；`UsersColumns.tsx` |
| 设置分区容器 | `src/features/settings/components/content-section.tsx` | `applications/admin/upstream/features/settings/components/content-section.tsx` | `features/settings/index.tsx`（路由 `/settings`） |

## 明确剔除的上游演示资产

- 已彻底剔除 `@faker-js/faker`、`src/features/users/data/users.ts`、`src/components/layout/sidebar-sponsors.tsx`、演示团队切换与虚构菜单/假动作；旧壳层 `AdminApplication.tsx`、`layout/{AppSidebar,Header}.tsx`、`routes/admin-route-elements.tsx` 已于 PR 8 删除并由 `check-arch-boundaries.mjs` 防止回归。
