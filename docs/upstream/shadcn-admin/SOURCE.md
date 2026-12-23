# shadcn-admin 上游来源、基准验证与差异清单

> 职责：记录管理端完整应用宿主所复用的 `satnaing/shadcn-admin` 精确版本、完整 `上游源码 → 本地文件 → 生产调用入口` 证据链，以及 `applications/admin/upstream/` 全部 23 个上游文件的精确差异与必要性说明。

## 锁定基线

| 项 | 锁定值 |
|---|---|
| 上游仓库 | `https://github.com/satnaing/shadcn-admin` |
| 版本标签 | `v2.2.1` |
| 精确 Commit SHA | `de00d9aecf83d50a2aba9770fdf25c4811b39281` |
| 许可证 | MIT |
| 独立基准构建 | `pnpm install --no-frozen-lockfile && pnpm build`（Vite 构建 461ms 通过） |
| 管理端路由依赖 | `@tanstack/react-router` + `@tanstack/router-plugin`（文件式路由 `routes/` -> `routeTree.gen.ts`，已移除 `lib/admin-router.tsx` 兼容层） |

## 23 个上游源码文件差异与必要性清单（`applications/admin/upstream/`）

| 本地文件（`upstream/` 下） | 状态 | 差异行数 | 非原样修改原因与必要性 | 生产调用入口 |
|---|---|---|---|---|
| `components/layout/header.tsx` | 原样一致 | `0` | 逐字节一致 | `authenticated-layout.tsx` |
| `components/skip-to-main.tsx` | 原样一致 | `0` | 逐字节一致 | `authenticated-layout.tsx` |
| `hooks/use-table-url-state.ts` | 原样一致 | `0` | 逐字节一致 | `DataTable.tsx` |
| `lib/cookies.ts` | 原样一致 | `0` | 逐字节一致 | `authenticated-layout.tsx` / `layout-provider.tsx` / `theme-provider.tsx` |
| `context/search-provider.tsx` | 适配 | `+1/-2` | 相对 import 路径 + 移除未安装的 `react-refresh` eslint 注释 | `authenticated-layout.tsx` |
| `context/theme-provider.tsx` | 适配 | `+1/-2` | 同上 | `router.tsx` |
| `context/layout-provider.tsx` | 适配 | `+2/-3` | 相对 import 路径 + `Collapsible` 收窄为 `'icon' \| 'none'` 匹配仓库 `sidebar.tsx` | `authenticated-layout.tsx` |
| `components/search.tsx` | 适配 | `+2/-2` | 改 `useSearch` / `Button` import 路径 | `authenticated-layout.tsx` |
| `components/theme-switch.tsx` | 适配 | `+6/-3` | 读取 `--background` CSS Token 替代硬编码色值（满足 `lint:design`） | `authenticated-layout.tsx` |
| `components/layout/main.tsx` | 适配 | `+3/-3` | 外层 `<main>` 改 `<div>` 避免与 `SidebarInset` 的 `<main>` 嵌套 landmark 冲突 | `UsersPage` / `DashboardPage` / `SettingsPage` / `AdminPageFrame` |
| `components/layout/types.ts` | 适配 | `+7/-20` | 去除演示 `User`/`Team`，增加 `testId` / `onPrefetch` / `exact` | `app-sidebar.tsx` / `nav-group.tsx` |
| `components/layout/nav-group.tsx` | 适配 | `+38/-24` | 透传 `testId` / `onPrefetch`，用 `SidebarMenu` 适配当前 `sidebar.tsx` | `app-sidebar.tsx` |
| `components/layout/app-sidebar.tsx` | 适配 | `+64/-15` | 删除赞助商/演示团队，接入 `getAdminNavGroups`、`tasksQuery` 角标与 `UserAccountMenu` | `authenticated-layout.tsx` |
| `components/layout/authenticated-layout.tsx` | 适配 | `+47/-16` | 接入 `useCurrentUser` Studio 守卫、层级面包屑 `AdminBreadcrumbs`（由 `route-manifest` 派生）与 `h-svh overflow-hidden` 适配工作区 | `router.tsx` |
| `components/command-menu.tsx` | 适配 | `+32/-44` | 删除静态菜单，接入按权限过滤的 `getAdminNavGroups` 与中文提示 | `search-provider.tsx` |
| `components/data-table/index.ts` | 适配 | `+2/-1` | 导出 `DataTableFacetedFilter` / `DataTableViewOptions`；剔除无后端接口的 `DataTableBulkActions` | `DataTable.tsx` / `UsersColumns.tsx` |
| `components/data-table/column-header.tsx` | 适配 | `+10/-15` | `@radix-ui/react-icons` → `lucide-react`（遵循 `components.json`）+ 中文菜单 | `UsersColumns.tsx` / `WorkflowsColumns.tsx` / `ExecutionsColumns.tsx` |
| `components/data-table/faceted-filter.tsx` | 适配 | `+3/-3` | `@radix-ui/react-icons` → `lucide-react` | `toolbar.tsx` |
| `components/data-table/view-options.tsx` | 适配 | `+4/-4` | `@radix-ui/react-icons` → `lucide-react` + `View`/`Toggle columns` 本地化为 `列显示`/`显示列`（已补齐 `DropdownMenuCheckboxItem`） | `toolbar.tsx` |
| `components/data-table/toolbar.tsx` | 适配 | `+35/-24` | `lucide-react` + 增加可选 `searchable` / `enableColumnVisibility` / `toolbarExtra` 扩展 | `DataTable.tsx` |
| `components/data-table/pagination.tsx` | 适配 | `+21/-15` | `lucide-react` + 增加可选 `totalRows` / `pageCount` 支持 `serverPagination` | `DataTable.tsx` |
| `features/settings/components/content-section.tsx` | 适配 | `+1/-1` | `children: React.JSX.Element` → `React.ReactNode` | `features/settings/index.tsx` |
| `features/settings/components/sidebar-nav.tsx` | 适配 | `+2/-2` | TanStack Router `to={item.href as never}`（已补齐 `ScrollArea orientation` 与 `buttonVariants`） | `features/settings/index.tsx` |

## 页面级完整迁移归属（阶段 A–D）

- **Users 模块**（`features/users/`）：`UsersProvider` + `Main` + `UsersPrimaryButtons` + `UsersTable`（统一 `DataTable` + TanStack Router Search Params）+ `DataTableRowActions` + `UsersDialogs`，接入真实 `usersApi`。
- **Settings 模块**（`features/settings/`）：上游 `Main fixed` + `SidebarNav` + `ContentSection` + TanStack Router 嵌套子路由（`/settings`、`/settings/runtime`）。
- **Dashboard 模块**（`features/dashboard/`）：完整复用上游 `Dashboard` 页面结构（`Main` + 垂直 `Tabs` Overview/Analytics + 4 列 KPI `Card` + 7 栏图表/近期记录 + 响应式）；图表复用上游 `recharts@^3.8.1` BarChart / AreaChart / SimpleBarList 结构（`features/dashboard/DashboardCharts.tsx`），数据全部接入真实 `/api/dashboard` 30 天聚合指标，不保留随机演示数据；业务区块（待办、已发布流程）作为真实能力保留。视觉对照基准为上游 `de00d9a:src/features/dashboard/*`。
- **平台资源页**（`Models` / `Agents` / `Applications` / `Workflows` / `Executions` / `HumanTasks` / `Sandbox*`）：通过 `AdminPageFrame` 接入上游 `Main` 与统一 `DataTable` 子系统，保留各领域专属编辑器与 `isSystemAsset` 只读保护；按 ADR 0013 收敛为统一 Agent 管理（`/agents`）与模型管理（`/models`，供应商 Accordion + 配置 Sheet + 模型详情 Sheet + 默认模型 Tab），流程测试内聚至 Studio 设计器，不再保留独立流程测试台。
- **统一 DataTable 列布局**：[DataTable.tsx](../../../apps/frontend/src/components/composite/DataTable.tsx) 恢复 `columnDef.meta`（`className` / `thClassName` / `tdClassName`）列宽与对齐控制，防止长文本挤出状态与操作列。
