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
| **对话引用契约与安全边界（#67 / PR1）** | [core-contracts.md](../contracts/core-contracts.md), [execution-reliability.md](../contracts/execution-reliability.md), [portal-chat.md](../design-system/page-specs/portal-chat.md) | `messages.metadata` (`references`, `intent`, `clientRequestId`), `workflow_runs.triggered_by_message_id` | `POST /api/conversations/:id/messages` (`references`, `intent`, `clientRequestId`), `GET /api/applications/:appId/conversations`（终端用户过滤） | `ConversationWorkspace` 发送幂等键 | `packages/contracts/src/contracts.test.ts`, `workbench-main-agent.adapter.test.ts`, `main-agent-router.test.ts`, `tests/integration/workflow-e2e.test.ts`（引用解析/越权/幂等/只读意图） | `implemented` |

### #55 调用级呈现
调用/分组身份与局部内容顺序：`packages/contracts/src/invocation-reducer.test.ts`；旧/新决策兼容：`packages/agent-protocol/src/supervisor-decision.test.ts`；生产投影：`run-activity-projection.test.ts` 与迁移后的 `message-projection.test.ts`；真实 A2A 同 Agent 并行同步屏障：`tests/integration/workflow-e2e.test.ts`；Portal 分组/精确调用详情/刷新及视觉证据：`tests/e2e/supervisor-collaboration.spec.ts`。独立审查和远端 CI 结果以 PR 实际记录为准。

### #57 独立真实 Agent SDK 模式
仅测试服务内实现（[ADR 0006](../adr/0006-isolated-agent-sdk-runtime.md)）；既有 A2A/Studio 接口、持久化和前端不变。实际 SDK 工具循环、Run 隔离、截断及取消：`apps/agent-test-service/src/runtime/agent-sdk-runtime.test.ts`；完整 Studio/DBOS/A2A/SDK/本地 HTTP 模型契约：`tests/integration/agent-sdk-pipeline.test.ts`。外部 DeepSeek 供应商及真实 Workbench 尚须在有授权凭证的环境验证。
