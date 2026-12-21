# 增量架构设计：主 Agent 对话编排层（Conversation Orchestration）

> 本设计是 [ADR 0007](../adr/0007-main-agent-conversation-orchestration.md) 的源码级增量实施方案。目标是**在不改动现有 Workflow 引擎核心语义和前端运行态 ViewModel 体系的前提下**，在 `Conversation` 与 `Workflow Runtime` 之间新增薄编排与适配层。

## 1. 现状代码审计结论（为什么必须增量而非重写）

基于对当前仓库最新源码的审查，现有底座已具备极高的直接复用度：

| 现有模块 | 当前源码位置 | 现状评估 | 增量策略 |
|---|---|---|---|
| Workflow 引擎与 DBOS 持久化 | `apps/backend/src/runtime/workflow-interpreter.ts`、`apps/backend/src/modules/runs.service.ts` | 稳定；已支持 DBOS 断点恢复、FEEL 分支、返工、并行、`human_task`、`applicationId` / `conversationId` 关联 | **零核心改动**；仅在终态/人工挂起处增加 DBOS 持久化唤醒钩子 |
| 事件契约与快照 Reducer | `packages/contracts/src/events.ts`、`reducer.ts`、`invocation-reducer.ts` | 稳定；双轨快照已统一、已记录 `firstSeq` / `lastSeq` | **零改动** |
| 前端运行态数据流与 ViewModel | `apps/frontend/src/hooks/useRunStream.ts`、`features/runtime/view-models.ts`、`run-activity-projection.ts`、`AgentReportCard.tsx` | 稳定；已基于 TanStack Query 单一事实源 + 引用计数 SSE + `CanvasWorkspaceProvider` 解耦 | **零重构**；作为主 Agent `workflow_call` 部件的嵌套渲染器直接复用 |
| 前端对话壳层 | `apps/frontend/src/features/conversation/ConversationWorkspace.tsx` | 已接入 `@assistant-ui/react`（`useExternalStoreRuntime`）与 `TabbedSideWorkspace` | **小幅增量**：支持纯文本主 Agent 消息、主 Agent 文本 SSE 流、以及执行期解锁输入框 |
| 持久化 Schema | `apps/backend/src/db/schema.ts` | `messages` 已有可空 `runId` 与 `metadata (jsonb)`；`workflow_runs` 已有 `application_id` 与 `conversation_id` | **向后兼容增量字段**：不破坏现有历史数据与管理端接口 |
| 隔离测试 SDK | `apps/agent-test-service/src/runtime/agent-sdk-runtime.ts` | 已隔离 `@openai/agents-core@0.23.2` + DeepSeek（ADR 0006） | **扩展独立主 Agent 测试入口**，严禁反向导入 `apps/backend` |
| 预览环境脚手架 | `server/studio-store.ts`、`server/llm-executor.ts` | 仅用于 AI Studio 单进程无 DB 预览 | 与生产 `apps/backend` 明确边界隔离，阶段 1 可同步提供预览体验但不作为生产架构权威 |

**当前真正缺失的唯一环节**：`ConversationsService.sendMessage` 直接无条件调用 `RunsService.createRun`，缺少位于其上的 **Main Agent 对话编排层 + Workflow 异步工具适配层**。

---

## 2. 目标分层与数据流

```text
User Chat (ConversationWorkspace · assistant-ui)
   │  POST /api/conversations/:id/messages  (接受用户消息，返回 assistantMessageId)
   │  GET  /api/conversations/:id/stream    (主 Agent 文本流 + 工具调用状态更新)
   ▼
ConversationOrchestratorService (apps/backend 新增)
   ├── 组装轻量上下文：最近窗口 messages + 当前会话 Run Digest（绝不塞入全量 execution_events）
   ├── WorkflowToolAdapter：从已发布 WorkflowDSL.start.inputSchema 自动派生工具定义与权限校验
   └── MainAgentAdapter (packages/agent-protocol 端口)
          ├── [生产] WorkbenchMainAgentAdapter -> NotImplementedException（待 SDK 第 6–8 项开放）
          └── [测试] TestMainAgentAdapter -> HTTP/A2A -> apps/agent-test-service (Agents SDK + DeepSeek)
                  │
                  │ Function Call: start_workflow / get_workflow_* / cancel_workflow / provide_human_input
                  ▼
           WorkflowToolAdapter (apps/backend)
                  │  1. RBAC + 参数 Zod/Ajv 校验 + 同会话并发上限检查
                  │  2. 调用现有 RunsService.createRun() -> 立即返回 { runId, status: "accepted" }
                  │  3. 写入 assistant message 的 workflow_call part（前端立即挂载 AgentReportCard + useRunState）
                  ▼
           Workflow Runtime (现有 DBOS + A2A，零重写)
                  │  终态 (completed/failed/cancelled) 或 waiting_human
                  ▼
           DBOS Durable Wakeup Step (幂等键: conv-wakeup:${runId}:${seq})
                  └── 投递 Run Digest 回 ConversationOrchestratorService -> 生成主 Agent 汇总/审批引导
```

---

## 3. 核心契约与模块增量设计

### 3.1 `packages/agent-protocol`：新增 `MainAgentAdapter` 端口（纯同构 ESM）

仅定义协议类型与接口，不引入任何 `node:*` 或 SDK 依赖：

```ts
export interface ConversationToolDefinition {
  name: string; // 如 start_workflow_<slug> 或固定生命周期工具名
  description: string;
  parametersSchema: Record<string, unknown>; // 由 WorkflowDSL.start.inputSchema 自动派生
  kind: 'workflow_start' | 'workflow_read' | 'workflow_control' | 'human_input';
  workflowId?: string;
}

export interface ConversationRunDigest {
  runId: string;
  workflowId: string;
  workflowName: string;
  status: string;
  startedAt: string;
  finishedAt?: string | null;
  summaryText?: string;
  keyOutputs?: Record<string, unknown>;
  artifactNames: string[];
  pendingHumanTasks: Array<{ taskId: string; nodeLabel: string; prompt: string }>;
}

export interface MainAgentTurnRequest {
  idempotencyKey: string;
  conversationId: string;
  agentRef: string;
  sessionCode?: string | null;
  systemInstruction: string;
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string; createdAt: string }>;
  runDigests: ConversationRunDigest[];
  tools: ConversationToolDefinition[];
  trigger: 'user_message' | 'workflow_wakeup';
  wakeupContext?: {
    runId: string;
    eventType: 'workflow.completed' | 'workflow.failed' | 'workflow.cancelled' | 'human_task.created';
    seq: number;
  };
}

export type MainAgentStreamEvent =
  | { type: 'session'; sessionCode: string }
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call_requested'; callId: string; toolName: string; args: Record<string, unknown> }
  | { type: 'tool_call_resolved'; callId: string; toolName: string; result: Record<string, unknown>; runId?: string }
  | { type: 'done'; finalText: string }
  | { type: 'error'; message: string };
```

> **工具执行归属约束**：即便测试环境在 `apps/agent-test-service` 内运行 `@openai/agents-core`，工具的**真正业务副作用**（`RunsService.createRun`、取消 Run、提交 `HumanTask`、权限校验）必须由 `apps/backend` 的 `WorkflowToolAdapter` 执行，测试服务只负责模型推理与回传工具调用意图（或回调受鉴权的内部工具端点），避免业务数据写入权泄露到测试服务。

### 3.2 `WorkflowToolAdapter`：从 DSL 自动派生 Schema 与四道护栏

1. **Schema 派生（防造轮子）**：纯函数 `compileWorkflowStartSchema(dsl)` 读取 `start` 节点 `config.inputSchema`（`VariableDef[]`），直接生成标准 JSON Schema（`type`, `description`, `required`），确保设计器修改入参后主 Agent 工具定义自动同步。
2. **缺参澄清护栏**：若 `start_workflow` 缺少 `required` 字段，工具返回结构化 `{ status: "missing_parameters", missingFields: [...] }`，主 Agent 据此向用户自然追问，严禁替用户编造批次号或金额。
3. **并发与幂等护栏**：同一 `conversationId` 对同一 `workflowId` 默认限制并发活跃 Run 数（默认 1，超限返回当前 `activeRunId` 提示用户等待或先取消）；每次 `start_workflow` 以 `conversationId + messageId + callId` 作为幂等键。
4. **两级上下文读取**：
   - **L1 常驻注入**：仅注入最近 N 条（默认 5 条）`ConversationRunDigest`（控制总字符预算，避免 Token 膨胀）。
   - **L2 按需下钻**：通过 `get_workflow_node_detail(runId, nodeId)` 按需读取单节点结构化输出与摘要，回答“为什么刚才维护核验判定不通过？”等深度追问。

### 3.3 数据库与 DTO 增量（100% 向后兼容）

1. **`conversations` 表**：新增可空列 `main_agent_session_code text`，用于映射 Workbench/Test 主 Agent 会话引用。
2. **`messages` 表**：保持现有列不变，规范化 `metadata` 结构（在 `@studio/contracts` 中用 Zod 定义 `MessagePartDto`）：
   - `kind: 'text'`（主 Agent 文本内容）
   - `kind: 'workflow_call'`（`callId`, `workflowId`, `workflowName`, `runId`, `arguments`, `status`）
   - `kind: 'tool_call'`（只读查询/控制工具的紧凑折叠记录）
   - `kind: 'wakeup_summary'`（标记由 DBOS 异步唤醒产生的汇总消息，携带 `wakeupKey` 防止重复生成）
3. **`workflow_runs` 表**：现有 `application_id`、`conversation_id` 已就位；补充可空 `triggered_by_message_id text` 与 `idempotency_key text`（唯一索引按需约束重复触发）。
4. **阶段 4 `applications` 能力组合扩展**：保留现有 `workflow_id` / `published_version_id` 作为兼容主流程，新增：
   - `applications.main_agent_id text`、`applications.main_agent_prompt text`
   - 关联表 `application_capabilities`（`application_id`, `capability_type: 'workflow' | 'connector' | 'skill'`, `target_id`, `tool_alias`, `tool_description`, `require_confirmation`, `enabled`），实现 Application 与 Workflow 多对多复用。

### 3.4 DBOS 持久化异步唤醒与竞态处理（阶段 2）

1. **持久化触发**：在 `WorkflowInterpreter` 写入 `workflow.completed` / `workflow.failed` / `workflow.cancelled` 或 `human_task.created` 后，调用 `DBOS.startWorkflow` 派生轻量 `deliverConversationWakeup(payload)`，使用固定 `workflowID = "conv-wakeup:" + runId + ":" + triggerKey` 保证服务重启不丢、重试不重复。
2. **串行化会话锁**：复用或轻量扩展会话级串行锁（按 `conversationId`）：若用户此刻正在和主 Agent 进行实时对话，唤醒任务等待当前主 Agent 回合结束再写入汇总消息，避免两条 assistant 流互相覆盖或乱序。
3. **鉴权边界**：在 Workbench 尚未开放后台无人值守用户委托（Gap #3 & #7）前，生产环境不得伪造用户 JWT；由应用服务身份（或明确提示需用户回到会话查看）遵守安全红线。

### 3.5 前端增量（复用 `assistant-ui` 与 `AgentReportCard`）

- **不新建第二套 Timeline/Store**：
  - `ConversationWorkspace.tsx` 的 `convertMessage` 根据 `msg.metadata.parts`（向后兼容旧消息仅靠 `msg.runId` 渲染）：
    - 纯 `text` → 渲染主 Agent 流式 `MarkdownContent`；
    - 含 `workflow_call`（携带 `runId`）→ 渲染主 Agent 简短说明 + **原样挂载现有 `AgentReportCard`**（内部继续使用 `useRunState(runId)` + `RunActivityTimeline` + `ExecutionTopology` 联动）。
  - Composer 的“停止”按钮仅控制主 Agent 当前生成流，不锁定后台 Workflow 执行期间的继续提问；Workflow 的停止按钮保留在对应的运行卡片与右侧拓扑栏内。

---

## 4. 阶段化交付与门禁验收计划

| 阶段 | 涉及范围 | 必须满足的门禁与验收 |
|---|---|---|
| **阶段 0（已完成）** | `docs/adr/0007-*`、`docs/contracts/workbench-platform-gaps.md`、`docs/architecture/conversation-orchestration-design.md` | `npm run lint:governance` 全绿；不改动稳定引擎与前端 |
| **阶段 1（最小闭环）** | `packages/agent-protocol` 新增 `MainAgentAdapter`；`apps/backend` 新增 `ConversationOrchestratorService` + `WorkflowToolAdapter` + `WorkbenchMainAgentAdapter`（骨架）；`apps/agent-test-service` 新增隔离主 Agent 端点；前端支持纯文本/工作流混排 | 场景 1（闲聊不启动 Run）、缺参追问不乱造批次号、场景 2（自然语言触发异步 Workflow 并立即展示卡片与拓扑）；Vitest + 真实浏览器验收 |
| **阶段 2（异步闭环）** | DBOS `deliverConversationWakeup`、Run Digest 注入、`get_workflow_node_detail`、前端执行期解锁输入 | 场景 3（历史结果追问不重跑）、场景 4（执行中插话直答）、Workflow 终态自动汇总且重启不丢 |
| **阶段 3（可靠与审批）** | `provide_human_input`、`cancel_workflow`、并发限制、幂等键、CASL RBAC 403 负例 | 对话内审批与审批卡片结果一致；非法越权调用返回 403；重复触发幂等命中 |
| **阶段 4（多能力组合）** | `application_capabilities` 表、管理端应用配置多 Workflow 绑定 | 单一助手按意图路由多条 Workflow；删除被多助手引用的 Workflow 返回 409 冲突保护 |
