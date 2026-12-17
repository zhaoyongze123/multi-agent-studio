# Multi-Agent Studio 系统架构（arc42 / C4 / DDD / ISO 25010）

> 本文档依据当前仓库真实代码基线编写，明确区分**已实现能力**与**目标演进能力**，并作为管理端（Studio）与用户端（Portal）双端演进的权威系统架构文档。

## 1. 架构目标与产品定位

Multi-Agent Studio 是构建在企业 Workbench 之上的**企业级多智能体应用平台**，采用**确定性工作流编排（Workflow）与局部自主协作（Supervisor）混合模式**：

- **管理端（Management Studio）**：面向流程设计人员、运维人员与管理员，提供应用发布管理、可视化流程编排（React Flow）、调试、版本发布、Agent 资源发现与执行运维。
- **用户端（End-User Portal）**：面向普通业务人员，提供已发布应用目录与多轮对话工作台（Chat + 带 Agent 身份标识的流式任务汇报 + 可展开实时执行拓扑 + 人工介入 + 产物联动）。

## 2. C4 架构视图

### 2.1 System Context（系统上下文）

```mermaid
flowchart LR
  BizUser["业务用户 (End User)"] -->|"使用已发布应用 / 多轮对话 / 人工审批"| Studio["Multi-Agent Studio"]
  Designer["流程设计者与管理员 (Designer / Ops)"] -->|"编排 DSL / 发布应用 / 运维监控"| Studio
  Studio -->|"A2A 协议 / Workbench SDK 调用 Agent"| Workbench["Workbench 平台与外部 Agent 运行时"]
  Studio -->|"PoC / 集成测试期替代外部依赖"| TestAgent["A2A Test Agent Service (隔离测试服务)"]
  Studio -->|"业务数据 / 检查点 / 事件 / 产物"| PG["PostgreSQL 17"]
```

### 2.2 Container View（容器视图）

```mermaid
flowchart TB
  subgraph Frontend["apps/frontend (React 19 + Vite + shadcn/ui + React Flow 13 + Zustand)"]
    UserPortal["用户端 Portal (/apps, /apps/:appId/chat)"]
    AdminPortal["管理端 Studio (/workflows, /studio, /executions, /inbox, /agents, /applications)"]
    SharedFeatures["共享领域能力 (ConversationWorkspace / AgentReport / ExecutionPanel / ArtifactViewer)"]
    UserPortal --> SharedFeatures
    AdminPortal --> SharedFeatures
  end

  subgraph Backend["apps/backend (NestJS 11 模块化单体 + Drizzle ORM + DBOS Transact)"]
    Controllers["REST & SSE Controllers (Applications / Conversations / Workflows / Runs / HumanTasks / Agents / Dashboard)"]
    AppServices["应用服务层 (RunsService / ApplicationsService / ConversationsService / DashboardService)"]
    Interpreter["通用 DSL 解释器 (DBOS Workflow + Agent/Supervisor/Condition/Parallel/Human/End)"]
    EventStore["EventStore & Snapshot Reducer"]
    SessionMgr["SessionManager (PostgreSQL Advisory Lock + Lease)"]
    Adapters["AgentAdapter (A2AAgentAdapter / WorkbenchAgentAdapter)"]
    Controllers --> AppServices --> Interpreter
    Interpreter --> EventStore
    Interpreter --> SessionMgr
    Interpreter --> Adapters
  end

  SharedFeatures -->|"REST API + SSE (ExecutionEvent)"| Controllers
  Backend --> PG[("PostgreSQL 17\n业务表 + DBOS 系统检查点")]
  Adapters -->|"JSON-RPC / SSE"| A2A["外部 A2A Agent / Workbench"]
```

## 3. DDD 战略设计与领域模型

### 3.1 域划分与限界上下文

| 域分类 | 限界上下文 | 核心职责 | 模块归属 |
|---|---|---|---|
| **核心域 (Core)** | 应用与对话上下文 (Application & Conversation) | 已发布应用目录、多轮会话、用户/助手消息与 Run 绑定 | `applications.*`, `conversations.*`, `packages/contracts` |
| **核心域 (Core)** | 编排与执行上下文 (Workflow & Execution) | DSL 解析、版本不可变快照、DBOS 确定性执行、Supervisor 局部委派 | `workflows.*`, `runs.*`, `runtime/workflow-interpreter.ts`, `packages/workflow-dsl` |
| **支撑域 (Supporting)** | 可观测与人工协同上下文 (Event, HumanTask & Artifact) | `ExecutionEvent` 持久化与投影快照、人工挂起与恢复、产物元数据与预览 | `event-store.service.ts`, `human-tasks.*`, `packages/contracts` |
| **支撑域 (Supporting)** | 会话治理上下文 (AgentSession) | 按 `reuse_run` / `reuse_node` / `fresh` 策略管理外部 Agent Context 与并发租约 | `session-manager.service.ts` |
| **通用域 (Generic)** | 鉴权与资源目录 (Actor & AgentRegistry) | 操作者身份识别、Agent 能力发现与可用性检查 | `actor.guard.ts`, `agents.*` |

### 3.2 实体所有权与业务不变量

```mermaid
flowchart LR
  App["Application"] -->|"绑定当前发布版本"| WF["Workflow"]
  WF -->|"1..N 不可变快照"| Ver["WorkflowVersion"]
  App -->|"1..N"| Conv["Conversation"]
  Conv -->|"1..N"| Msg["Message (user / assistant)"]
  Msg -->|"可选触发 0..1"| Run["WorkflowRun"]
  Ver -->|"版本绑定 (Run 启动时锁定)"| Run
  Run -->|"1..N"| NodeExec["NodeExecution"]
  NodeExec -->|"1..N (技术重试)"| Attempt["NodeAttempt"]
  Run -->|"1..N"| Ev["ExecutionEvent (seq 单调递增)"]
  Run -->|"0..N"| HT["HumanTask"]
  Run -->|"0..N"| Art["Artifact"]
  Run -->|"Session 策略绑定"| Sess["AgentSession (session_bindings)"]
```

核心业务不变量：
1. **版本不可变与运行绑定**：`WorkflowRun` 启动时绑定 `workflowVersionId`（默认取 `Application.publishedVersionId` 或 `Workflow.publishedVersionId`），运行期间修改草稿不影响已启动的 Run。
2. **对话与执行隔离**：`Conversation` 归属于单个 `Application`；用户消息（`Message`）持久化后再触发 `WorkflowRun`；`assistant` 汇报消息通过 `runId` 关联真实执行状态，禁止前端定时器伪造进度。
3. **业务返工 vs 技术重试分离**：`NodeAttempt` 记录同一节点内部的技术重试；业务条件分支回环产生新的 `NodeExecution` 轮次（`iteration` 递增），并严格受 `maxLoops` / `maxTurns` 约束。
4. **Supervisor 局部自治边界**：`Supervisor` 节点在受控的 `maxTurns` 与已配置 `memberAgents` 范围内进行多轮工具/成员委派，底层复用 `AgentAdapter`、`SessionManagerService`、`EventStoreService` 与 `Artifact` 落库契约，不引入独立并行引擎。
5. **事件单一事实来源**：`execution_events` 与 `execution_snapshots` 由 `EventStoreService` 原子更新；`Run` 终态与 `HumanTask` 决议具备幂等保护。

## 4. 关键运行场景时序

### 4.1 多轮会话启动与流式联动

1. 用户在用户端 Portal 选择已发布 `Application`，发送业务消息至 `POST /api/conversations/:id/messages`。
2. `ConversationsService` 在事务中持久化用户 `Message` 与占位 `assistant` `Message`，调用 `RunsService.startWorkflowRun` 创建 `WorkflowRun`（记录 `applicationId`、`conversationId`）并启动 DBOS 工作流。
3. 前端订阅 `GET /api/runs/:id/stream`（SSE），通过共享 `useRunStream` + `reduceExecutionEvent` 同步更新对话汇报气泡、侧边 React Flow 节点状态、节点详情与产物列表。
4. 断线重连时通过 `afterSeq` 从 `execution_events` 增量补偿；若序号出现缺口则重新拉取 `GET /api/runs/:id/snapshot`。

### 4.2 混合编排：Supervisor 节点、并行汇聚与人工恢复

- **Parallel**：通过 `Promise.all` 并发调度分支并按 `joinStrategy`（`all` / `any`）汇聚。
- **Supervisor**：在单个 DBOS 节点执行中，先调用配置好的 `supervisorAgentRef` 进行决策/规划，按需将任务委派给 `memberAgents`（受 `maxTurns` 与成员 `maxCalls` 限制），每步均通过 `DBOS.runStep` 执行并写入 `ExecutionEvent` 与 `Artifact`，最终汇总结构化输出。
- **Human**：写入 `human_tasks`（`pending`）后通过 `DBOS.recv` 持久化挂起；人工提交后更新 `human_tasks`（带并发冲突检测）并发送 `DBOS.send` 唤醒工作流。
- **Replay**：回放模式仅消费只读 `snapshot` 与历史 `execution_events`，不触发任何外部 Agent 调用或副作用。

## 5. ISO 25010 质量属性与验收场景

以下为架构设计的目标质量场景与验证方式（禁止将目标指标冒充为已测压结果）：

| 质量属性 | 场景与设计保障 | 验证方式 |
|---|---|---|
| **功能正确性** | 通用 DSL 解释器支持 `start / agent / supervisor / condition / parallel / human / end`，前后端共享 Zod 契约 | 共享包单测 + PostgreSQL 集成测试 + Playwright E2E |
| **可靠性与容错** | DBOS 检查点持久化、PostgreSQL 行锁/Advisory Lock 防并发写 Session、外部调用带幂等键与超时控制 | 集成测试验证重复提交幂等、人工任务并发冲突保护 |
| **交互体验** | 管理端与用户端共用 `ConversationWorkspace` / `ExecutionPanel` / `ArtifactViewer`，状态由真实 SSE 驱动 | Storybook 组件验收 + 真实浏览器 E2E（含暗黑模式与窄屏） |
| **可维护性与模块化** | 复杂编排下沉至 `RunsService` / `ApplicationsService` / `ConversationsService`，`packages/*` 零框架依赖 | `pnpm check:arch` + `pnpm check:design` + `pnpm check:governance` |
| **可观测性** | `Pino` 结构化日志关联 `runId`、`dbosWorkflowId`、节点 `nodeId` 与 `attempt` | 后端运行日志核验与执行中心 Trace/Timeline |

## 6. 生产部署拓扑与演进边界

- **当前阶段（模块化单体）**：`apps/frontend` 静态资源 + `apps/backend`（NestJS + DBOS）+ `PostgreSQL 17`；`apps/agent-test-service` 仅作为隔离测试服务，不进入生产部署镜像。
- **信任与网络边界**：前端仅访问 `apps/backend` `/api/*`；外部 Agent 调用统一经 `AgentAdapter` 出口网关，配合环境变量密钥与平台 Actor 鉴权；生产环境待 Workbench 正式开放对应接口后替换 `WorkbenchAgentAdapter` 骨架。
- **数据迁移与备份**：PostgreSQL 启动幂等执行 `ensureSchema`（`CREATE TABLE IF NOT EXISTS` + 增量 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`），保证历史运行记录向后兼容；升级前使用 `pg_dump` 备份核心数据库。
- **拆分触发条件**：仅当出现明确的独立扩容、故障隔离或合规隔离需求时，才将解释器 Worker 或产物存储从模块化单体中拆出。

## 7. 相关文档

- [后端分层架构规范](./backend-architecture.md)
- [核心执行与可靠性契约](../contracts/execution-reliability.md)
- [ADR 0004: 双端路由与对话领域模型演进](../adr/0004-dual-portal-and-conversation-domain.md)
