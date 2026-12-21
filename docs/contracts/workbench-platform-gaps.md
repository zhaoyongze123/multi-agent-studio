# Workbench 平台接口现状与能力边界

基于对 `@basilos-ai/workbench-sdk`（`0.1.0-beta.7` 与 `0.1.0-beta.9`）及 `examples/fieldnotes` 的只读源码审计，记录如下边界：

## 1. 已确认接口（SDK 已有实证）

- **浏览器身份验签**：`sdk.getBrowserUser(headers, appId)`（`x-workbench-user-assertion`，TTL 最长 45s）。
- **应用级服务身份**：`sdk.asService().forApp(code).request(...)`（`client_credentials` 模式，支持后台自动刷新）。
- **网关用户委托上下文**：`sdk.readUserContext(headers)` + `sdk.asUser(context)`（依赖请求头 `x-workbench-request-context`，JWT 存私有 `WeakMap`，无 Refresh Token）。
- **Chat 基础接口**：`GET /client/chat/models`、`POST /client/chat/sessions/{sessionCode}/messages`（异步返回 `runId`，附件为内联 Base64）、`GET /client/chat/sessions/{sessionCode}/messages`（分页拉取）。
- **Studio 文件接口**：目录树、结构化搜索、批量详情与预签名下载 URL。

## 2. 尚未开放的平台能力（待平台侧确认）

1. **Agent 目录发现 API**：列举企业可用 Agent、能力描述、Skills、权限范围与结构化契约。
2. **指定 Agent 执行 API**：按 `agentId` 发起任务（而非仅指定 `model`）。
3. **后台无人值守用户委托 / 应用代执行授权**：支撑跨天人工审批恢复、并行长任务与定时触发时的持续鉴权。
4. **细粒度 SSE 事件流**：Workbench Agent Runtime 对外推送 Token Delta、Tool Call、Sub-Agent 委派与 Artifact 事件；且 SDK 需放开自定义 `Accept: text/event-stream` 请求头。
5. **跨 Session 原生 Artifact 引用**：避免 512 KiB Base64 内联附件瓶颈。
6. **主 Agent 动态工具注册与外部回调协议（ADR 0007 新增核验项）**：Workbench 主 Agent 是否允许业务应用基于已发布 Workflow DSL 动态注册外部工具（JSON Schema / MCP / Webhook Tool），并在主 Agent 决定调用工具时将 Function Call 路由回 Studio 的 `WorkflowToolAdapter`。
7. **主 Agent 异步工具结果回注与服务端主动唤醒（ADR 0007 新增核验项）**：当 `start_workflow` 先异步返回 `{ runId, status: "accepted" }`，数十秒或数小时后 Workflow 完成/挂起人工审批时，Workbench 是否支持在无浏览器请求头（无 `x-workbench-request-context`）场景下，通过应用/委托凭据向指定 `sessionCode` 回注结果并触发主 Agent 生成汇总回复。
8. **主 Agent 细粒度对话流式事件协议（ADR 0007 新增核验项）**：除 `POST /client/chat/sessions/{sessionCode}/messages` 异步提交 + 分页拉取外，是否开放主 Agent 实时文本 Delta 与 `tool_call` 生命周期 SSE 流。

## 3. APP 侧隔离策略

- Multi-Agent Studio 通过 `packages/agent-protocol` 定义的 `AgentAdapter`（工作流专业节点）与 `MainAgentAdapter`（对话主 Agent，见 [ADR 0007](../adr/0007-main-agent-conversation-orchestration.md)）屏蔽底层差异。
- `apps/backend/src/adapters/workbench-agent.adapter.ts` 及后续 `WorkbenchMainAgentAdapter` 仅保留接口骨架并显式抛出 `NotImplementedException`，严禁编造或模拟未开放的 Workbench 接口。
- 平台开放前，工作流节点与主 Agent 对话编排均通过独立 `apps/agent-test-service`（标准 A2A / HTTP 协议）进行端到端真实验证；禁止将 `@openai/agents-*` 引入 `apps/backend` 生产依赖。
- 可选 `AGENT_TEST_RUNTIME=agents-sdk` 模式运行真正的单 Agent SDK 工具循环，DeepSeek 为外部模型提供商；业务系统仍为隔离测试数据。通过该模式不构成 Workbench 授权、主 Agent 动态工具回调或事件接口的真实验收。
