# ADR 0007: 主 Agent 对话编排与 Workflow 异步工具化架构

- **状态**：已定版（阶段 0 架构基线，按阶段 1–4 增量实施）
- **日期**：2026-12-18
- **关联**：[ADR 0004](./0004-dual-portal-and-conversation-domain.md)、[ADR 0005](./0005-assistant-ui-and-message-parts.md)、[ADR 0006](./0006-isolated-agent-sdk-runtime.md)、[Workbench 平台接口边界](../contracts/workbench-platform-gaps.md)、[增量架构设计](https://github.com/zhaoyongze123/multi-agent-studio/blob/04691ae2d7c7dbe13c7a5cdc0ad711c1d4fb5f4b/docs/architecture/conversation-orchestration-design.md)

## 背景

在现有实现中，`Application` 与单一 `workflowId` 强绑定，`ConversationsService.sendMessage` 对用户的每一条输入都会无条件创建一次 `WorkflowRun`（“1 条消息 = 1 次工作流运行”）。这导致日常咨询、追问已有运行结果、参数澄清、执行期间插话等高频对话场景都无法自然处理。

产品目标定位于 **Agent-native Conversational Workflow Platform**：用户始终与一个主 Agent 自然对话，而复杂、强确定性的企业业务流程由主 Agent 作为可调用工具按需触发，内部继续由 Studio Workflow Runtime（DBOS + A2A + 条件/并行/返工/人工介入）保证确定性边界。

同时必须严守项目红线：
1. **不重复建设 Agent Runtime**：生产环境主 Agent 的推理与工具循环由 Workbench Runtime 提供，测试环境复用隔离在 `apps/agent-test-service` 中的 Agent SDK + DeepSeek（ADR 0006）；严禁将测试 SDK 或自研 Agent 循环引入 `apps/backend` 生产依赖。
2. **不动摇已稳定底座**：已稳定的 Workflow DSL 解释器、事件契约与 Reducer、ViewModel 投影、执行拓扑与 `AgentReportCard` 保持复用，只在其上增量新增对话编排层与适配层。
3. **严禁编造 Workbench 接口**：在 `@basilos-ai/workbench-sdk` 未证实动态工具注册、异步结果回注与主 Agent 流式协议前，`WorkbenchMainAgentAdapter` 仅保留显式 `NotImplementedException` 骨架。

## 决策内容

### 1. 主 Agent 运行时边界（生产 Workbench / 测试隔离 SDK）
- 在 `packages/agent-protocol` 新增纯同构的 `MainAgentAdapter` 端口契约，屏蔽主 Agent 底层运行时差异。
- **生产适配（`apps/backend`）**：新增 `WorkbenchMainAgentAdapter` 骨架，待 [workbench-platform-gaps.md](../contracts/workbench-platform-gaps.md) 中第 6–8 项平台能力开放并经真实 SDK 核验后再接入。
- **测试适配（`apps/agent-test-service`）**：复用 ADR 0006 隔离的 `@openai/agents-core` + DeepSeek 提供主 Agent 对话与 Function Calling 测试端点，经 HTTP/A2A 协议供 Studio 后端调用。`apps/backend` 不引入 `@openai/agents-*` 或模型推理循环。

### 2. Workflow 作为异步生命周期工具（DSL 唯一事实源）
- 不为 Workflow 维护第二套手工 Tool Schema；由纯函数从已发布 `WorkflowDSL.start.inputSchema` 自动派生标准 Function Calling JSON Schema。
- 将 Workflow 封装为异步生命周期工具族，而非阻塞式同步函数：
  - `start_workflow`：校验权限与参数，异步启动 Run 并立即返回 `{ runId, status: "accepted" }`；缺少必填参数时由主 Agent 追问澄清，禁止编造关键业务参数。
  - `get_workflow_status` / `get_workflow_result` / `get_workflow_node_detail`：提供「常驻轻量 Run Digest + 按需下钻节点明细」两级只读查询，避免将全量事件流塞入主 Agent 上下文导致 Token 膨胀。
  - `cancel_workflow`：取消指定活跃 Run。
  - `provide_human_input`：向等待人工介入的 `human_task` 提交结构化审批决策（与前端审批卡片共用同一服务层校验与幂等边界）。

### 3. 持久化异步唤醒（复用 DBOS，拒绝纯内存回调）
- Workflow 到达终态（`completed` / `failed` / `cancelled`）或进入 `waiting_human` 时，不得依赖进程内 `EventEmitter` 回调唤醒主 Agent（进程重启会丢失通知）。
- 直接复用现有 DBOS 持久化执行机制：在 `WorkflowInterpreter` 触发终态/挂起时，通过带稳定幂等键（`conv-wakeup:${runId}:${terminalSeq}` 或 `conv-wakeup:${runId}:human:${taskId}`）的 DBOS 持久化步骤/子工作流投递唤醒事件至 `ConversationOrchestratorService`。
- 若唤醒到达时用户正在与主 Agent 进行当前轮流式对话，不强行中断当前流，而是按会话串行队列顺序衔接或在下一轮上下文中合并呈现。

### 4. 三类 ID 边界与单一事实来源
- `conversationId`：用户与主 Agent 的持续对话容器；PostgreSQL `messages` 表（含结构化消息部件）是对话历史唯一权威事实来源。
- `agentSessionId`（持久化在 `conversations.main_agent_session_code`）：主 Agent 外部运行时会话引用，仅作协议映射，不与 `messages` 形成双写冲突。
- `runId`：单次 Workflow 执行实例；一个 `conversationId` 可关联 0 到 N 个 `runId`，生命周期彼此解耦。

### 5. 前端零推翻复用（`assistant-ui` + 现有运行态 ViewModel）
- 继续以 `@assistant-ui/react`（`useExternalStoreRuntime`）承载统一对话流：
  - 纯主 Agent 回复（`runId = null`）：渲染流式 Markdown（`Streamdown`）。
  - 触发 Workflow 的消息部件（`workflow_call`）：直接挂载现有 `AgentReportCard` + `useRunState(runId)`，点击卡片或「执行拓扑」联动现有 `TabbedSideWorkspace` 与 `CanvasWorkspaceProvider`。
- 输入框运行态仅绑定主 Agent 当前文本回复流，不再被后台长耗时 Workflow 锁死，天然支持执行期间继续提问、追问或发起取消。

### 6. Application 模型向后兼容演进
- 保持现有 `applications.workflow_id` / `published_version_id` 在阶段 1–3 完全兼容（作为默认绑定的主工作流工具）。
- 在阶段 4 增量扩展为「1 个 `Application` = 1 个 `mainAgent` 配置 + 多个 `capabilities`（`workflows[]` / `connectors[]` / `skills[]`）」，支持一个助手绑定多个已发布工作流、一个工作流被多个助手复用。

## 分阶段实施路线

| 阶段 | 核心交付 | 退出验收标准 |
|---|---|---|
| **阶段 0** | ADR 0007、源码审计、Workbench SDK 能力核验与增量架构设计 | 明确生产/测试边界、零编造 Workbench 接口、通过 `lint:governance` |
| **阶段 1** | `MainAgentAdapter` + `ConversationOrchestrator` + `WorkflowToolAdapter` 最小闭环 | 普通闲聊直答、缺参追问澄清、按需异步启动 Workflow 并实时渲染卡片与拓扑 |
| **阶段 2** | DBOS 持久化异步唤醒 + Run Digest / 节点下钻 | Workflow 执行期间可继续对话；终态自动唤醒汇总；基于历史 Run 精准追问不重跑 |
| **阶段 3** | 对话内人工介入、取消、幂等、断线恢复与 RBAC 校验 | `provide_human_input` 与审批卡片一致；重放/重启不重复汇总；403/并发上限覆盖 |
| **阶段 4** | Application 多能力组合模型（多 Workflow / Connector / Skill） | 一个助手按意图路由多个工作流；同一工作流被多个助手安全复用 |

## 影响与权衡

- **正面**：彻底解决“自然多轮对话”与“确定性多 Agent 流程”之间的产品矛盾；最大程度复用 DBOS、A2A、事件契约、`assistant-ui` 与运行态 ViewModel。
- **约束**：生产环境主 Agent 切换至 Workbench 前置依赖平台开放动态工具注册、异步回注与流式对话接口；在此之前通过独立 `apps/agent-test-service` 完成端到端合约验证，验收报告必须严格区分测试服务验证与 Workbench 生产联调。
