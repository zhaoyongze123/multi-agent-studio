# 0012 管理端完整应用基座迁移与双端边界（Proposed）

- 状态：Proposed（待 PR 2 上游基座验证后批准）
- 日期：2026-12-23
- 相关：[ADR 0009](0009-agent-first-engineering-knowledge.md)、[ADR 0010](0010-admin-application-architecture.md)、[ADR 0011](0011-native-asset-and-provider-boundary.md)、[MIGRATION-READINESS](../upstream/shadcn-admin/MIGRATION-READINESS.md)

## 背景与规则冲突审计

尽管 `application-first` Skill 已要求优先复用完整应用，但既有治理资产中存在 5 处与“完整应用宿主迁移”直接冲突的约束，导致 Agent 在之前重构中只能做局部页面组织移植：

| 治理资产 | 当前冲突约束 | 对完整应用复用的限制 |
|---|---|---|
| [ADR 0010](0010-admin-application-architecture.md) | 方案 C 明确只移植 `shadcn-admin` 的页面组织与布局模式，不引入 TanStack Router | 阻断直接运行并集成上游完整应用壳与文件路由 |
| [apps/frontend/AGENTS.md](../../apps/frontend/AGENTS.md) | 强制要求保留 React Router 7 与现有 `DataTable` 实现 | 阻断上游 `RouterProvider` 与 `features/users` 等完整模块接入 |
| [capability-ownership.json](../design-system/capability-ownership.json) | `admin-application-shell` 明确禁止引入 TanStack Router 或第二套路由框架 | 使上游 `src/main.tsx` / `src/routes/*` 无法合法落地 |
| [asset-registry.json](../design-system/asset-registry.json) | `shadcn-admin-layout`、`shadcn-admin-data-table`、`shadcn-admin-settings` 版本仅登记为 `pr2-adapted` / `pr3-adapted` / `pr6-adapted` | 缺乏可追溯的上游精确 Commit SHA，策略停留在 `source-adaptation` |
| [check-arch-boundaries.mjs](../../scripts/check-arch-boundaries.mjs) | 规则 #9/#10/#11/#12/#15 绑定 `AdminApplication`、`route-manifest.ts`、React Router 入口与 `DataTable.tsx` | 门禁直接阻止替换旧应用壳与旧表格实现 |

> **PR 1 约束**：在本 ADR 获得批准并完成 PR 2 基座验证前，**不撤销或放宽上述既有生产门禁**，以确保当前生产管理端持续受保护。

## 候选架构方案

- **方案 A：保留 React Router 7，重组管理端**：改动面小，但需持续把 `satnaing/shadcn-admin` 的 TanStack Router 路由、搜索参数与布局状态手工改写为 React Router 7，容易再次退化为逐组件移植。
- **方案 B：整个 `apps/frontend` 迁移至 TanStack Router**：上游兼容度高，但会波及已冻结并稳定运行的 Chat 端（`assistant-ui` + React Router），回归风险不可控。
- **方案 C（推荐在 PR 2 优先做可行性 PoC 验证）：Chat 与 Admin 拆分为独立前端 App**：
  - `apps/frontend` 保留现有 Chat 端（`assistant-ui` + React Router 7），零回归风险。
  - `apps/admin`（候选）以锁定版本 `satnaing/shadcn-admin@de00d9aecf83d50a2aba9770fdf25c4811b39281`（`v2.2.1`，TanStack Router）作为完整应用宿主。
  - 共享契约、API Client、Auth 协议、Workflow DSL 与公用领域组件提取至 `packages/*`，严禁 `apps/*` 相互直接 import；部署层面通过同一网关/同源域名暴露，不引入微前端、不新建后端服务。

## PR 2 必须验证的 7 个架构前置问题

在正式批准方案 C 并进入 PR 3 前，PR 2 必须逐项给出实测结论：

1. **登录状态与凭证共享**：同源网关下 Cookie / Token 如何在 Chat 与 Admin 之间无感共享与失效同步。
2. **路径冲突评估**：`/apps`、`/sandbox/*`、`/login` 等既有路径在单网关反代下是否存在路由前缀冲突。
3. **Chat 与 Admin 跳转**：双端切换时的导航体验、返回路径与未登录重定向闭环。
4. **共享代码下沉 `packages/*`**：API Client、Contracts、错误映射与公用领域组件从 `apps/frontend/src` 提取到 `packages/*` 的构建与循环依赖检查。
5. **Playground 归属**：`features/sandbox/playground` 重度依赖 `assistant-ui`，需明确其保留在 Chat App 还是通过共享包/路由嵌入 Admin。
6. **双端主题一致性**：Tailwind v4 Neutral 主题变量、暗黑模式与字体 Token 在双端保持完全一致。
7. **开发、构建与部署成本**：本地 `env:start`、CI 耗时、Playwright E2E 端口编排与生产镜像体积评估。

## 后果

- 若 PR 2 验证方案 C 可行，则正式批准本 ADR，并在 PR 3–PR 8 中分步解除 ADR 0010 冲突条款、更新 `capability-ownership.json`、`asset-registry.json`（改为精确 Commit SHA）及 `check-arch-boundaries.mjs`，最终在 PR 8 删除旧管理端实现。
- 若 PR 2 验证方案 C 成本过高，则基于实测证据回退修订为方案 A 或方案 B 的细化落地路线。
