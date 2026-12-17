# 产品设计与 UX 审计基线（UX Audit Baseline）

> **审计基线**：`main` 分支提交 `e345d58`（PR #21 + PR #23 合并后）。
> **审计视角**：资深产品设计师（Product Designer）& 用户体验设计师（UX Designer）。

## 1. 审计结论总览

当前版本已具备真实可运行的后端领域底座（`Application` / `Conversation` / `Message` / `Supervisor` / `DBOS` / `SSE`）与基础工程门禁，但在**产品架构、权限治理、App Shell 一致性与 AI Workspace 体验**方面存在结构性断层：

| 审计维度 | 基线现状（`e345d58`） | 发现的问题与 UX 影响 | 目标整改（Phase 2） |
|---|---|---|---|
| **身份与 RBAC 权限** | `apps/backend/src/common/actor.guard.ts` 仅解析 `x-workbench-user-id`，无角色表、无 `/api/me`、无 `@RequireRoles` | 任意用户可直接访问管理端页面并调用管理端 API；双端分离仅停留在路由层，无真实权限隔离 | 引入 `users` 表与四角色 RBAC、后端 `@RequireRoles` 强制 403 拦截、Admin `/users` 页面与前端 403 边界 |
| **管理端 App Shell** | `apps/frontend/src/components/layout/AppSidebar.tsx` 左下角仅有一个主题切换按钮，侧栏顶部直接放「用户端门户」平级菜单 | 缺少成熟 SaaS Console 的左下角用户头像/角色/个人设置/门户切换锚点；用户无法感知当前登录身份与角色 | 抽取共享 `UserAccountMenu` 锚定于左下角，收口个人资料、主题切换与双端切换 |
| **用户端 App Shell** | `apps/frontend/src/components/layout/PortalShell.tsx` 仅为一条 48px 顶栏，无左侧边栏 | 脱离 ChatGPT-style AI Workspace 心智模型；用户端顶部直接暴露「管理端」链接，未受权限控制 | 将 `PortalShell` 升级为基于 `SidebarProvider` 的可折叠左侧边栏（应用入口、新建对话、历史会话、左下角 `UserAccountMenu`） |
| **对话历史布局** | `apps/frontend/src/features/conversation/ConversationWorkspace.tsx` 内部自建了一栏 `w-64` 历史会话侧栏 | 在 `PortalShell` 顶栏下再嵌套局部侧栏，视觉割裂且与全局左侧边栏职责重复 | 将历史会话与新建对话提升至 `PortalShell` 左侧边栏，使中间对话流保持纯净居中阅读体验 |
| **验收门禁** | 仅覆盖构建、Lint、设计静态检查、功能集成与功能 E2E | 缺乏权限边界 E2E、多视口/暗黑模式真实截图视觉回归与独立产品/UX 验收 | 在 `docs/quality/` 建立 Product / UX / Visual Gate，并在 E2E 中纳入权限矩阵与全量截图基线 |

## 2. 正向资产保留清单

以下既有能力经审计确认符合长期演进方向，Phase 2 **严格复用，不推倒重做**：
- 后端 `ApplicationsService`、`ConversationsService`、`RunsService`、`DashboardService`、`EventStoreService`、`SessionManagerService` 与通用 DSL 解释器；
- 前端 `useRunStream`、`useRuntimeStore`、`AgentReportCard`、`ExecutionSidePanel`、`WorkflowCanvas`、`ExecutionInspector`、`DataTable`、`FormDialog`、`StatusBadge`、`HumanTaskForm`、`ArtifactViewer`。
