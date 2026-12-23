# shadcn-admin 下一阶段集成准备与兼容性基线

> 职责：为 PR 2–PR 8 管理端完整应用基座迁移提供依赖兼容性分析、13 个核心业务域保留清单、18 条现有路由映射及分阶段实施路线。权威设计规范见 [ADR 0012](../../adr/0012-admin-full-app-host-migration.md) 与 [shadcn-admin Skill](../../../.agents/skills/shadcn-admin/SKILL.md)。

## 1. 上游基准与核心依赖兼容性分析

- **上游仓库**：`https://github.com/satnaing/shadcn-admin`
- **锁定版本**：`v2.2.1`（Commit `de00d9aecf83d50a2aba9770fdf25c4811b39281`，MIT）
- **基线对比对象**：`apps/frontend/package.json`（仓库 Commit `2b23464`）

| 依赖 / 工具 | 当前 `apps/frontend` | `shadcn-admin@v2.2.1` | 兼容性评估与处理策略 |
|---|---|---|---|
| Router | `react-router-dom@^7.6.0` | `@tanstack/react-router@^1.168.22` | 核心差异点：若采用独立 `apps/admin`（方案 C），可原生运行 TanStack Router 且不影响 Chat 端 |
| React | `^19.1.0` | `^19.2.5` | 同属 React 19，兼容（独立 App 可直接用上游版本；共享 `packages/*` 需注意 React types 兼容） |
| Vite | `^6.3.0` | `^8.1.6` | 构建工具大版本差异；独立 App 可独立演进，若同仓合并需统一插件 |
| Zod | `^3.25.76` | `^4.3.6` | Zod v3 → v4 存在 Schema API 差异；共享 `@studio/contracts` 需明确版本边界或适配器 |
| TypeScript | `^5.9.3` | `~6.0.3` | `packages/*` 与根 `tsconfig` 需保持兼容检查 |
| pnpm | `11.1.2`（根 `packageManager`） | `12.23.0` | 保持仓库根 `pnpm@11.1.2` 统一安装与 lockfile 锁定 |
| Tailwind CSS | `^4.1.0` | `^4.2.2` | 同属 Tailwind v4，CSS 变量主题完全兼容 |
| TanStack Table | `^8.21.3` | `^8.21.3` | 主版本一致；**注意补充 `serverPagination` 服务端分页适配** |
| TanStack Query | `^5.76.0` | `^5.99.0` | 同属 v5，QueryClient 与查询模式兼容 |
| React Hook Form | `^7.56.4` | `^7.72.1` | 同属 v7，与 `@hookform/resolvers` 兼容 |
| Faker | 未引入（生产禁止） | `@faker-js/faker@^10.5.0` | **必须剔除**：严禁进入生产包，业务列表全部接真实后端 API |

## 2. 现有路由与 13 个核心业务域迁移清单

当前 `apps/frontend/src/applications/admin/route-manifest.ts` 共声明 **18 条管理端路由**（含 `studio`/`admin`/`sandbox` 三级 `access` 守卫），迁移时必须完整保留能力与权限边界：

| 业务域 | 现有路由 / 模块入口 | 迁移归属阶段 | 保留要求 |
|---|---|---|---|
| 应用壳 / 布局 / 导航 | `AdminApplication`、`AppSidebar`、`Header` | PR 3 | 替换为上游 `AuthenticatedLayout` + `AppSidebar` + `Header` + `Search` |
| 用户与权限 | `/users`（`features/users`，`admin` 守卫） | PR 4 | 复用上游 `features/users`，保留 `api.ts`/`queries.ts`/`schema.ts` 与 `serverPagination` |
| 模型管理 | `/models`（`features/models`） | PR 5 | 统一模型注册表：供应商 Accordion + 配置 Sheet + 模型详情 Sheet + 默认模型 Tab（ADR 0013） |
| Agent 管理 | `/agents`（`features/agents`） | PR 5 | 统一入口：Native 可编辑区块 + 外部 Provider 只读发现（ADR 0013） |
| 应用管理 | `/applications`（`features/applications`） | PR 5 | 保留版本、编排绑定与发布生命周期 |
| Native / Sandbox 资产 | `/sandbox/{skills,connectors,playground}`；历史 `/sandbox/{agents,models}` 仅重定向 | PR 5 | 保留 `sandboxEnabled` 守卫与 `isSystemAsset` 只读保护 |
| 流程中心与设计器 | `/workflows`、`/studio/:workflowId` | PR 6 | 保留 Workflow DSL 校验与 React Flow / ELK 画布 |
| 流程测试（内聚设计器）& Playground | `/studio/:workflowId` 内 `StudioTestConsole`、`/sandbox/playground` | PR 6 | 保留 `WorkspaceLayout` 与 `assistant-ui` Runtime 装配；历史 `/workspace` 仅重定向 |
| 执行中心 / 实时 / 回放 | `/executions`、`/executions/:runId`、`/replay/:runId` | PR 6 | 保留真实 SSE、`seq` 去重、拓扑与历史回放 |
| 待办中心（HITL） | `/inbox`（`features/human-tasks`） | PR 6 | 保留人审、审批、拒绝与恢复 |
| 概览仪表盘 | `/`（`features/dashboard`） | PR 7 | 完整复用上游 Dashboard 布局与 recharts 图表，接入真实 `/api/dashboard` 聚合指标 |
| 系统设置 | `/settings`（`features/settings`） | PR 7 | 接入真实配置与运行状态，无假数据与工程自述 |
| 产物预览（Artifacts） | `FilePreviewRenderer`（多工作区复用） | PR 6 | 保留 Streamdown / SheetJS / PDF.js 真实预览能力 |

## 3. 完整应用迁移阶段与完成状态

1. **PR 1–PR 3（已完成）**：建立官方 `shadcn` Skill、项目 `shadcn-admin` Skill、`.agents/skills-lock.json`、ADR 0012（双宿主同源分区架构）、上游应用壳与原生 TanStack Router 宿主。
2. **阶段 A（已完成）**：补齐 `DropdownMenuCheckboxItem` / `DropdownMenuShortcut`；收敛唯一上游 `DataTable` 子系统（`toolbar` / `pagination` / `column-header` / `faceted-filter` / `view-options` / `use-table-url-state.ts`）与 TanStack Router 原生 URL 状态（删除旧 `components/blocks/data-table/`）；完整迁移上游 `Users` 模块（`UsersProvider` / `Main` / `UsersPrimaryButtons` / `UsersTable` / `DataTableRowActions` / `UsersDialogs`）并完成三组视觉对照与 E2E 验收。
3. **阶段 B（已完成）**：补齐 `ScrollArea orientation` 与 `buttonVariants`；完整迁移上游 `Settings` 模块（`Main fixed` + `SidebarNav` + `ContentSection`）并接入 `/settings` 与 `/settings/runtime` 嵌套子路由，删除自研 `SettingsLayout.tsx`。
4. **阶段 C（已完成）**：完整迁移上游 `Dashboard` 页面组合（`Main` + `Tabs` + 4 列 KPI `Card` + 7 栏布局）并接入真实 `useDashboardQuery()` 指标。
5. **阶段 D（已完成）**：通过 `AdminPageFrame`（`Main` + 标题操作行）与唯一 `DataTable` 子系统统一对齐 `Models`、`Agents`、`Applications`、`Workflows`、`Executions`、`HumanTasks` 与 `Sandbox*` 资源页面，保留领域编辑器与专业工作区（`Studio`、`Workspace`、`LiveExecution`、`Replay`、`Playground`）。
6. **阶段 E（已完成）**：归档 23 个上游文件精确差异清单与生产调用链，通过 `pnpm check:all` 与多视口真实浏览器验收。
