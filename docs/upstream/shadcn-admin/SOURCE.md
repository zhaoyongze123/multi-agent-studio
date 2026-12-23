# shadcn-admin 上游来源、基准验证与接入清单

> 职责：记录管理端完整应用宿主所复用的 `satnaing/shadcn-admin` 精确版本、独立构建实测结论与选定的上游核心源码边界。

## 锁定基线

| 项 | 锁定值 |
|---|---|
| 上游仓库 | `https://github.com/satnaing/shadcn-admin` |
| 版本标签 | `v2.2.1` |
| 精确 Commit SHA | `de00d9aecf83d50a2aba9770fdf25c4811b39281` |
| 许可证 | MIT |
| 独立基准构建 | `pnpm install --no-frozen-lockfile && pnpm build`（Vite 构建 461ms 通过） |
| 管理端路由依赖 | `@tanstack/react-router`（已在 `apps/frontend/package.json` 锁定安装） |

## 选定的上游核心复用模块（接入真实生产调用链）

1. **应用上下文与布局壳（PR 3）**：
   - `src/context/{theme-provider,layout-provider,search-provider}.tsx`
   - `src/components/layout/{authenticated-layout,app-sidebar,nav-group,nav-user,header,main,types}.tsx`
   - `src/components/{search,command-menu,profile-dropdown,theme-switch}.tsx`
2. **表格子系统与 URL 状态（PR 4）**：
   - `src/components/data-table/{index,column-header,faceted-filter,pagination,toolbar,view-options,bulk-actions}.tsx`
3. **业务页面结构（PR 4 / PR 7）**：
   - `src/features/users/components/*`（接入现有真实 `api.ts`/`queries.ts`/`schema.ts`/`adapters.ts`）
   - `src/features/settings/components/{sidebar-nav,content-section}.tsx`（接入真实系统连通性与运行状态）
   - `src/features/dashboard/*` 布局骨架（接入真实指标契约）

## 明确剔除的上游演示资产

- 严禁引入 `@faker-js/faker`、`src/features/users/data/users.ts`、`src/components/layout/sidebar-sponsors.tsx`、虚构团队切换与模拟通知/任务页面。
