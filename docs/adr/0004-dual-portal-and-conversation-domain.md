# ADR 0004: 管理端/用户端双端架构与 Application-Conversation-Message 领域演进

- **状态**：已定版（增量演进中）
- **日期**：2026-12-17

## 背景

Multi-Agent Studio 早期 PoC 将流程编排（Studio）与任务运行混在管理侧视角中，缺少面向普通业务用户的“已发布应用 -> 多轮对话 -> 流式协作汇报”领域模型，同时后端缺少 `Application` / `Conversation` / `Message` 持久化实体，且 `RunsController` 直接承担了启动校验与 DBOS 调度逻辑。

## 决策内容

1. **双端分离与能力共享**：
   - **管理端（Studio）**：保留 `/dashboard`、`/workflows`、`/studio/:id?`、`/executions/:id?`、`/inbox`、`/agents`、`/settings`，并新增 `/applications` 管理应用与发布版本绑定。
   - **用户端（Portal）**：独立路由 `/apps`（应用广场）与 `/apps/:appId/chat/:conversationId?`（对话工作台），使用面向业务用户的简洁布局。
   - **共享领域组件**：双端共享 `ConversationWorkspace`、`AgentReport`、`ExecutionPanel`（含 React Flow 只读运行态与回放）、`HumanTaskForm`、`ArtifactViewer` 与 `useRunStream` 状态流，不重复建设两套画布或两套 SSE 订阅。
2. **对话 UI 基础设施选型（`assistant-ui` 评估结论）**：
   - **不引入 `@assistant-ui/react`** 作为核心消息容器。原因：当前仓库已内置 `shadcn/ui`、`Streamdown` 语义流式渲染需求、以及与 `ExecutionEvent` / `NodeExecution` / `HumanTask` / `Artifact` 深度双向联动的领域状态（Zustand + `useRunStream`）；强行接入 `ExternalStoreRuntime` 会增加消息格式双向同步与自定义节点卡片适配成本，且违背“不引入职责重叠框架”原则。
   - 继续基于 `shadcn/ui` + 自有紧凑领域组件构建 `ConversationWorkspace` 与 `AgentReport`。
3. **新增平台领域表与向后兼容迁移**：
   - 新增 `applications`、`conversations`、`messages` 三张 PostgreSQL 表；在 `workflow_runs` 增加可空的 `application_id` 与 `conversation_id` 外键引用列。
   - 保持现有 `/api/workflows/:id/runs` 等管理端接口与历史记录 100% 兼容，将启动逻辑下沉到 `RunsService` 供 `RunsController` 与 `ConversationsService` 共同复用。
4. **分两阶段 PR 增量交付**：
   - **PR A（后端领域底座与文档）**：完成架构文档、共享契约、数据库表、后端 Service/Controller 与 `Supervisor` 节点执行器。
   - **PR B（双端前端与双向联动）**：完成用户端 Portal、共享 Chat/Report/Execution 联动组件、管理端 `/applications` 与双端 Playwright E2E。
