# 需求追踪与验收覆盖矩阵（Requirements Traceability Matrix）

> 本矩阵将产品规格、实体生命周期、数据库模型、后端接口、前端入口与自动化验收逐项绑定。任何新增或修改能力必须在本表登记状态。

| 能力域 | 需求 / 契约依据 | 领域与数据表 | 后端 API | 前端页面 / 组件 | 自动化验收（集成 / E2E） | 当前审计状态 |
|---|---|---|---|---|---|---|
| **工作流创建/编辑/发布** | [product-design-contract.md](../design-system/product-design-contract.md) | `workflows`, `workflow_versions` | `GET/POST/PUT /api/workflows*`, `publish` | `WorkflowsPage`, `StudioPage` | `workflow-e2e.test.ts`, `studio-workflow.spec.ts` | `verified` |
| **工作流归档/恢复/安全删除** | [entity-lifecycle.md](../product/entity-lifecycle.md), [workflows.md](../design-system/page-specs/workflows.md) | `workflows.status` (`draft`/`published`/`archived`), `applications`/`workflow_runs` 引用检查 | `POST /api/workflows/:id/archive\|restore`, `DELETE /api/workflows/:id` (409 冲突保护) | `WorkflowsPage`（归档/恢复/删除 + `ConfirmDialog`） | `workflow-e2e.test.ts`, `rbac-and-lifecycle.spec.ts` | `verified` |
| **应用管理与发布绑定** | [applications.md](../design-system/page-specs/applications.md) | `applications` | `GET/POST/PATCH /api/applications*` (`@RequireRoles`) | `ApplicationsPage` (`/applications`) | `workflow-e2e.test.ts`, `portal-chat.spec.ts` | `verified` |
| **用户端应用广场与多轮对话** | [portal-chat.md](../design-system/page-specs/portal-chat.md) | `conversations`, `messages`, `workflow_runs` | `GET/POST /api/applications/:id/conversations`, `GET /api/conversations/:id`, `POST .../messages` | `PortalShell` (ChatGPT 风格侧栏), `AppsPortalPage`, `AppChatPage`, `ConversationWorkspace`, `AgentReportCard`, `ExecutionSidePanel` | `workflow-e2e.test.ts`, `portal-chat.spec.ts` | `verified` |
| **统一左下角账号菜单** | [app-shell.md](../design-system/page-specs/app-shell.md) | `users` | `GET /api/me` | `UserAccountMenu`（挂载于 `AppSidebar` & `PortalShell` 底部） | `portal-chat.spec.ts`, `rbac-and-lifecycle.spec.ts` | `verified` |
| **四角色 RBAC 与 403 边界** | [user-roles.md](../product/user-roles.md), [users.md](../design-system/page-specs/users.md) | `users` (`id`, `display_name`, `email`, `role`, `status`) | `ActorGuard` + `@RequireRoles` + `/api/admin/users*` | `UsersPage` (`/users`), `ForbiddenState` | `workflow-e2e.test.ts`, `rbac-and-lifecycle.spec.ts` | `verified` |
| **Supervisor 局部自主协作** | [system-architecture.md](../architecture/system-architecture.md) | `node_executions`, `node_attempts`, `artifacts` | `executeSupervisorNodeStep` | `WorkflowNodeCard`, `AgentReportCard` | `workflow-e2e.test.ts` (Supervisor 端到端) | `verified` |
| **多视口与暗黑视觉回归** | [testing-standards.md](./testing-standards.md) | — | — | 全站关键页面（`1440x900` Light / `1024x768` Dark） | `dashboard-ux.spec.ts`, `portal-chat.spec.ts`, `rbac-and-lifecycle.spec.ts` | `verified` |
