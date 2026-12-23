# 0012 管理端完整应用基座迁移与双宿主分区架构

- 状态：Accepted（PR 2 完成上游基座验证与架构决策）
- 日期：2026-12-23
- 相关：[ADR 0009](0009-agent-first-engineering-knowledge.md)、[ADR 0010](0010-admin-application-architecture.md)、[ADR 0011](0011-native-asset-and-provider-boundary.md)、[SOURCE](../upstream/shadcn-admin/SOURCE.md)、[MIGRATION-READINESS](../upstream/shadcn-admin/MIGRATION-READINESS.md)

## 背景与规则冲突审计

尽管 `application-first` Skill 已要求优先复用完整应用，但既有治理资产中存在 5 处与“完整应用宿主迁移”直接冲突的约束：

| 治理资产 | 原冲突约束 | 演进处置 |
|---|---|---|
| [ADR 0010](0010-admin-application-architecture.md) | 方案 C 仅移植 `shadcn-admin` 页面组织与布局模式，禁止 TanStack Router | 由本 ADR 替代管理端宿主决策部分 |
| [apps/frontend/AGENTS.md](../../apps/frontend/AGENTS.md) | 强制保留 React Router 7 与旧 `DataTable` | PR 3/PR 4 随基座与表格迁移同步更新 |
| [capability-ownership.json](../design-system/capability-ownership.json) | `admin-application-shell` 禁止引入 TanStack Router | PR 3 更新为 `satnaing/shadcn-admin@de00d9a + TanStack Router` |
| [asset-registry.json](../design-system/asset-registry.json) | `pr2-adapted` / `pr3-adapted` / `pr6-adapted` 非精确上游 SHA | PR 3/PR 4/PR 7 逐项锁定为 `de00d9aecf83d50a2aba9770fdf25c4811b39281` |
| [check-arch-boundaries.mjs](../../scripts/check-arch-boundaries.mjs) | 规则 #9/#11 绑定旧 `AdminApplication` 与旧 `DataTable.tsx` | PR 3/PR 4 随真实迁移更新门禁归属 |

## PR 2 上游基准验证与 7 项前置问题实测结论

已拉取 `satnaing/shadcn-admin` 精确 Commit `de00d9aecf83d50a2aba9770fdf25c4811b39281`（`v2.2.1`）并在独立环境执行 `pnpm install && pnpm build`（Vite 构建 461ms 通过，产出完整 dist）。结合本仓实际源码核验，得出 7 项前置结论：

1. **登录状态与凭证共享**：本仓前端所有 API 通过同源 `/api` 代理访问，Cookie/Session 与 `useCurrentUser` 在同源单域下天然共享。
2. **`/apps` 路径冲突**：Chat 门户独占 `/apps` 与 `/apps/:appId/chat*`；管理端全部 18 条路由（`/`、`/inbox`、`/workspace`、`/applications`、`/workflows`、`/studio/:workflowId`、`/agents`、`/models`、`/executions*`、`/replay/:runId`、`/users`、`/settings`、`/sandbox/*`）均不与 `/apps` 冲突。
3. **Chat 与 Admin 跳转**：跨子应用跳转使用标准同源导航（`<a href="/apps">` / `<a href="/">`），彻底避免两个 Router 实例互相抢占历史栈。
4. **共享代码下沉约束**：`packages/*` 受 `isomorphic-packages` 门禁限制（禁止 `react`、`window`、`document`），无法直接承载 UI 组件与 `DataTable`；若强行拆分独立 `apps/admin`，需复制或重构大量共享 UI 与 Playground 组件。
5. **Playground 归属**：`features/sandbox/playground` 重度依赖 `assistant-ui` 的 `StudioRuntimeAssembly`，留在同一 `@studio/frontend` 包内可直接复用唯一 Runtime 装配而不违反 `single-chat-runtime-assembly`。
6. **双端主题一致性**：共享同一套 `src/index.css`（Tailwind v4 Neutral 主题变量），通过 `ThemeProvider` 与 `document.documentElement.classList` 同步暗黑模式。
7. **开发、构建与部署成本**：`@tanstack/react-router` 已实测安装至 `@studio/frontend`（与 React 19.1 / Vite 6.3 / TS 5.9 零冲突），保持 `demo-env.mjs`、5175 端口与现有 CI 编排零改动。

## 最终决策：双宿主同源分区架构（Dual-Host Single-Bundle Partition）

在 `@studio/frontend` 内采用顶层路径硬分区，兼得“零改动冻结 Chat 端”与“完整运行 `shadcn-admin` 原生应用宿主”：

- **Chat 子应用（冻结）**：`pathname === '/apps' || pathname.startsWith('/apps/')` 继续运行原 `BrowserRouter` + `PortalShell` + `assistant-ui`（React Router 7）。
- **Admin 子应用（迁移目标）**：其余全部路径运行原生 `@tanstack/react-router` + `satnaing/shadcn-admin@de00d9a` 完整应用宿主（`AuthenticatedLayout`、`AppSidebar`、`Header`、`SearchProvider`、`LayoutProvider`、`ThemeProvider`、`DataTable`、Users/Settings/Dashboard 结构），通过 Adapter 接入真实 NestJS API 与 TanStack Query。

## 后果

- 按 PR 3 → PR 8 顺序渐进切换管理端宿主、Users、平台资源、专业工作区、Dashboard/Settings，并在 PR 8 淘汰旧管理端壳层。
- Chat 端与后端契约全程零回归风险。
