# Workbench 平台接口现状与能力边界

基于 2026-12-21 对 Workbench 平台仓库（`workbench-backend@fbdacf387`、`workbench-runtime@606532a`、`workbench-sdk@f715ffe`、`workbench-frontend@28b715b2`）的静态契约核查，记录已确认接口、能力边界与 Multi-Agent Studio 的适配策略。

## 1. 三套外部 / 内部通道定位

| 代号 | 路径与鉴权 | 核心路由 | 定位与适用边界 |
|---|---|---|---|
| **A（推荐）** | `/basilcraw/api/application/v1/agents/:agentCode`，`Authorization: Bearer <accessToken>`（`audience: 'workbench'`、`scopes: ['agents.invoke']`） | `POST A/chat`、`GET A/U`、`GET A/U/stream` | 应用级与用户委托（`user_delegated`）官方入口。`application` 模式支持 HTTPS URL `attachments`（≤15 项 / 100 MiB）。**无 `cancel` 路由** |
| **P** | `/basilcraw/api/public/v1/agents/:agentId`，`Authorization: Bearer <API_KEY>`（可选 `X-Workbench-Token`） | `POST P/chat`、`GET P/U`、`GET P/U/stream`、`GET P/models`、`GET P/usage`、`POST P/U/cancel` | 独立 Public API。仅持共享密钥时不含 Studio 最终用户身份，需自行隔离租户与会话 |
| **C（内部）** | `/basilcraw/api/client/chat`，平台成员登录态 | 成员会话、附件上传、交互恢复、`tool.*` 全量事件 | 仅供平台成员前端使用，**不适用于**业务应用服务端对服务端调用 |

> 注：下文 `U` 表示相对路径 `conversations/:conversationId/runs/:runId`，所有雪花 ID 均保持十进制字符串。

## 2. 核心能力核查矩阵与 Studio 适配策略

| 能力 | 平台实证状态 | 平台真实契约 | Studio 适配策略 |
|---|---|---|---|
| **1. Agent 目录发现** | 部分支持 | 入口 A 无统一目录和能力/健康查询接口；管理员可查 `GET /basilcraw/api/admin/applications/:applicationId/agents` | Studio 通过 `WORKBENCH_AGENT_CATALOG_JSON` / `WORKBENCH_AGENT_CODES` 及本地 `agent_registry` 维护经管理员确认的 `agentCode` 清单 |
| **2. 指定 Agent 执行与 SSE 流式** | **已支持** | `POST A/chat` 接收 `{ message (1–10000), conversationId?, requestId?, modelId?, attachments? }`，返回 `{ conversationId, runId, status, resultUrl, streamUrl }`；`streamUrl` 推送 SSE（仅 7 类事件：`run.snapshot`、`message.delta`、`message.segment.completed`、`interaction.requested`、`run.completed`、`run.failed`、`run.cancelled`） | `WorkbenchPlatformClient` + `WorkbenchAgentAdapter` 直接对接入口 A：校验 `streamUrl`/`resultUrl` 同源，消费 7 类 SSE 事件，终态或异常 EOF 后一律 `GET resultUrl` 核对最终 `answer` 与用量；**禁止单按 SSE `id` 去重**（快照与终态可能同 `id`） |
| **3. 后台无人值守鉴权** | **已支持** | `client.getApplicationToken({ audience: 'workbench', scopes: ['agents.invoke'] })` | 跨天人工审批恢复与后台长任务统一使用应用级凭据，不依赖浏览器请求头 |
| **4. 结构化输出约束（`outputSchema`）** | **暂不支持** | 无 `outputSchema` / `response_format`；`GET resultUrl` 仅返回拼接后的纯文本 `answer` | 强依赖 `prompt_enforced` + 适配层 `post_parse`（从 `answer` 提取 JSON 并通过 `Ajv` 校验 `outputSchema`） |
| **5. 工具过程与产物清单** | 部分支持 | `tool.started`/`tool.completed`/`tool.failed` 仅在 C 可见，**A/P 全部过滤**；A/P 无 `artifacts[]` 清单或生成事件 | A/P 链路严禁从自然语言伪造子工具调用卡片或产物下载链接；输入文件仅在 `application` 模式下通过获准公网 HTTPS `attachments` 传递 |
| **6. 取消执行** | 部分支持 | 入口 A **无 `cancel` 路由**（P 和 C 有） | `WorkbenchAgentAdapter.cancelRunTasks` 执行本地 `AbortController` 中止流读取并标记工作流节点取消（软取消） |
| **7. 外部 Workflow 工具（Workflow-as-Tool）** | 部分支持 | 不支持每轮动态传 `tools[]` 或 MCP 地址；支持 `WorkbenchClient.publishContract(doc, version, expectedRevision)`（`POST /basilcraw/api/application/contracts`）发布带 `x-workbench-action`、`x-workbench-required-scopes`、`x-workbench-identity-modes` 的 OpenAPI 文档，主 Agent 通过 `workbench_action_search` / `workbench_action_execute` 发现并由平台网关携带 `X-Workbench-Gateway-Actor` 回调 Studio | `WorkbenchActionContractService` 将已发布 Workflow 与标准生命周期工具编译为 OpenAPI 3.0 契约并推送；`WorkbenchActionsController` 使用 `verifyGatewayRequest` 验签（严禁混入 `Authorization`/`Cookie`/`X-Workbench-Token`）后直接复用 `WorkflowToolAdapter` 执行 |
| **8. 异步工具回注唤醒原 Run** | **暂不支持** | 不支持 HTTP 202 挂起后按 `jobId` 异步回调唤醒原 Run | Studio 管理 `runId <-> conversationId` 绑定：`WorkbenchMainAgentAdapter` 按 `conversationId` 串行排队，待旧 Run 终态完成后，用新的 UUID v4 `requestId` 在同一 `conversationId` 发起新一轮汇总消息（新 Run） |
| **9. 外部交互等待（`interactionRequired`）** | 外部不可作答 | A/P 仅返回布尔值 `interactionRequired: true`（不暴露 `interactionId` 与 `requestSchema`） | 适配层显式识别 `waiting_human` / `interactionRequired: true` 并上抛 `WorkbenchAgentInteractionRequiredError`，避免静默卡死 |

## 3. APP 侧隔离策略

- Multi-Agent Studio 通过 `packages/agent-protocol` 定义的 `AgentAdapter`（工作流专业节点）与 `MainAgentAdapter`（对话主 Agent，见 [ADR 0007](../adr/0007-main-agent-conversation-orchestration.md)）屏蔽底层差异。
- `AGENT_PROVIDER=workbench` 时，[provider-config.ts](../../apps/backend/src/adapters/provider-config.ts) 禁止任何自动回退到 Sandbox；工作流节点由 `WorkbenchAgentAdapter` 执行，对话主 Agent 由 `WorkbenchMainAgentAdapter` 执行。
- `AGENT_PROVIDER=sandbox` 时，继续通过独立 Sandbox 服务进行端到端验证；禁止将 `@openai/agents-*` 或 Sandbox 测试服务依赖引入 `apps/backend` 生产链路。

## 模型管理边界

模型管理建议不是平台已开放接口：models.list/get/getCapabilities/test 与 agents.run 的 modelOptions 均须平台 SDK/真实接口确认后才可接入。供应商凭证仅存服务端；vision/reasoning 参数受真实模型能力约束，不凭 UI 开关推断支持。参见本仓库 [model-registry.ts](../../packages/contracts/src/model-registry.ts) 与 [models.service.ts](../../apps/backend/src/modules/models.service.ts)。以上外部平台实证为 2026-12-21 静态记录，不代表本 PR 完成远端联调。
