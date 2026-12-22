# 核心业务契约规范（Core Contracts）

> 所有核心契约由 `packages/*` 纯 ESM 同构包定义，前后端共用单一事实来源（SSOT）。

## 1. Workflow DSL（`@studio/workflow-dsl`）
- **文件**：[schema.ts](../../packages/workflow-dsl/src/schema.ts)、[validator.ts](../../packages/workflow-dsl/src/validator.ts)
- **一级节点（9 类）**：`start`、`agent`、`supervisor`、`condition`、`parallel`、`loop`、`human`、`subflow`、`end`。
- **静态校验**：唯一 `start`、至少 1 个 `end`、全节点可达性、无界环路拦截（必须为显式 `loop` 或带 `maxReworkCount` 的 `isRework` 边）、引用节点存在性与非自引用校验。

## 2. Variable Mapping（`@studio/variable-engine`）
- **文件**：[index.ts](../../packages/variable-engine/src/index.ts)
- **稳定引用**：通过不可变 `nodeId`（如 `nd_calc.output.dataRevision`）引用上游输出，节点显示标题（`label`）修改不破坏引用。
- **作用域解析**：`resolveAvailableVariables(dsl, targetNodeId)` 沿控制流反向遍历祖先节点，并包含指向当前节点的 `isRework` 返工来源（用于引用维护反馈）。

- 可达不等于保证可用；分支、循环首轮/上一轮、并行汇聚、子流程应区分 guaranteed/optional/unavailable，运行时再次校验。optional 有明确默认/空语义；跨分支 state 需声明合并策略；env 只暴露授权注册配置，禁止任意读取进程环境。FEEL 限定表达式/输入大小及函数能力，条件严格布尔。上述为目标约束，现有祖先遍历不等于完整作用域实现。

## 3. Task Instruction Template
- `BindingExpr(template)` 支持 `{{token}}` 变量插值，运行时由 `renderInstructionTemplate` 渲染；大体积产物通过 `artifactBindings` 引用传递，禁止直接拼接进 Prompt 正文。
- 远程 Agent 结构化输出由 `A2AAgentAdapter` 基于节点 `outputSchema` 使用 `Ajv` 校验。

- 指令只描述节点任务交接，不覆盖 Agent system prompt；template 与 refs 原子更新，输入绑定和指令引用共享数据源。输出无效优先修复/提取，不自动重执行有副作用操作。

## 4. Agent Invocation（`@studio/agent-protocol`）
- **文件**：[index.ts](../../packages/agent-protocol/src/index.ts)
- 统一 `AgentAdapter` 接口（`listAgents`、`invoke`），请求强制携带 `idempotencyKey`、`sessionCode`、`runId`、`nodeId`、`attempt`、`timeoutMs`。

## 5. Session Management（`SessionManagerService`）
- 支持 4 种策略：`new_per_attempt`、`reuse_within_run`、`reuse_by_key`、`inherit_workspace`。
- 通过 `session_bindings` 持久化映射及 `withSessionLock` 串行化并发写入保护，映射 A2A `contextId` ↔ `sessionCode`。

## 6. Execution Events & Snapshot（`@studio/contracts`）
- **文件**：[events.ts](../../packages/contracts/src/events.ts)、[reducer.ts](../../packages/contracts/src/reducer.ts)
- 每个事件包含 `eventId`、`runId`、严格单调递增 `seq`、`timestamp`、`nodeId`、`attempt`、`branchKey`、`type`、`payload`。
- SSE 推送附带 `id: <seq>`，断线重连通过 `Last-Event-ID` 或 `afterSeq` 从 `execution_events` 补发增量，前端 `reduceExecutionEvent` 按 `event.seq <= prev.appliedSeq` 幂等去重。

## 7. Artifact Reference
- 运行产物落库 `artifacts` 表（`id`、`run_id`、`node_id`、`attempt`、`name`、`mime_type`、`size_bytes`、`version`），事件仅传递轻量 `ArtifactRefDto`。

## 8. 验证边界
以上记录现有契约和基础实现，不证明所有配置被消费。节点级 Session 隔离、分支确定可用性、事件补发无遗漏、稳定逻辑操作幂等及执行 occurrence 仍需专项验证/整改；目标不变量以 [execution-reliability](execution-reliability.md) 为准。

## 9. 调用级执行呈现
- 新事件在原有 payload 中持久化 `InvocationIdentity`、`CollaborationPlan` 和 `partId`；兼容旧事件，不新增重复事件表。逻辑 occurrence ID 由 run/node/业务轮次确定，技术 attempt 独立；组 member 顺序在派发前确定。
- `invocation.started/accepted/completed/failed/cancelled`、`group.started/completed/failed` 经 Zod 验证；既有 node delta/tool/artifact 事件携带 invocationId 与 partId。远端 task/context 在接受时记录，缺失 task 不生成虚假 ID。
- 快照可选 invocations/groups/transitions 是兼容扩展；同一 reducer 驱动实时、快照及回放。旧快照无需 DB DDL 迁移。旧版活动中的 DBOS 工作流必须在部署前 drain；不能跨不兼容 step 序列直接恢复。
- A2A 测试服务通过显式 typed data Part 扩展提供工具生命周期，Workbench 未证实的工具能力不推断。

## 10. 对话消息引用、意图与幂等
- **共享契约文件**：[references.ts](../../packages/contracts/src/references.ts)、[platform.ts](../../packages/contracts/src/platform.ts)
- **`ContextReference`**：`kind` 为 `message` / `artifact` / `run` / `attachment`，含 `id?`、`sourceId`、`label?`、`excerpt?`、`runId?`、`version?`、`locator?`。`locator` 覆盖文本偏移/标题/行号、Excel `sheet`+`range`、PDF `page`、JSON `jsonPath` 与执行 `nodeId`/`invocationId`/`attempt`。
- **预算**：单条消息最多 8 个引用，单条摘录上限 4000 字符，总摘录预算 12000 字符（`fitContextReferencesToBudget`）。
- **`MessageIntent`**：`ask`（默认）、`explain`、`summarize`、`translate`、`rewrite`、`regenerate`、`resummarize`、`execute`；`resolveMessageIntentPolicy` 映射为 `standard` / `read_only` / `execute`。意图只表达用户目的，不是授权凭证。
- **请求扩展**：`SendMessageRequest` 增加 `references`、`intent`、`clientRequestId`。引用与意图独立于结构化 `input`，不会命中 `input` 直接启动工作流的分支。
- **持久化与兼容**：引用、意图与 `clientRequestId` 写入 `messages.metadata`，`MessageDto` 顶层输出 `references`（默认 `[]`）与 `intent`（默认 `ask`）；旧消息无需迁移即可读取。
- **服务端引用解析**：消息/附件引用必须属于当前会话，产物/执行记录引用必须属于当前会话的 Run；校验存在性、产物版本（`version` 不一致拒绝）、消息摘录必须为原文子串、执行节点存在性。引用不存在、越权或版本无效时返回 400 拒绝请求，不静默替换内容。
- **对象级授权**：终端用户仅可访问自己创建的会话（含列表、详情、SSE、消息、附件、产物与 Run），工具层读取 Run 与提交人工审批同样按调用者身份校验；越权返回 403。
- **发送幂等**：`clientRequestId` 派生确定性用户/助手消息 ID，主键唯一约束保证并发重复提交只写入一组消息；重放直接返回已有消息与 Run；同 key 不同内容返回 409；已写入但回复尚未创建时返回 409 处理中。
- **Provider 适配**：`MainAgentTurnRequest` 增加 `references` 与 `intent`。Sandbox 将引用块与只读说明注入 system prompt，并仅向模型暴露查询类工具；Workbench 将引用块注入本轮 message 文本。无模型兜底路径同样基于引用内容响应只读操作。
- **只读边界**：只读意图禁止携带结构化 `input`（400）；Sandbox 执行器仅放行 `workflow_read` 标准工具与 `read_attachment`，写工具调用返回 `readonly_intent_blocked`；流程唤醒与重新汇总使用只读策略。Workbench 平台暂不能保证远端 Action 只读隔离，只读意图在 Workbench 模式下返回 403 安全禁用，不以 Prompt 约束冒充权限控制。

## 11. 证据溯源与推荐追问
- **来源引用扩展**：`ConversationCitationPartSchema` 增加可选 `version`、`mimeType`、`sizeBytes`、`locator`（复用 `ContextReferenceLocator`），兼容历史 citation parts；`buildRunCitations` 仅从真实 Run 快照（节点/调用/尝试/输出）、`artifacts` 表（同名取最新版本）与 Run 输出提取业务实体构建 citation parts，服务端持久化到最终回答 `messages.metadata.parts`，不解析模型正文生成资源 ID。
- **文件定位**：`buildFileLocator` 按文件类型生成定位——PDF `page`、Excel/CSV `sheet`+`range`、Markdown `heading`+行号、JSON `jsonPath`、代码/文本行号；前端 `FilePreviewRenderer` 展示定位条并定位 PDF 页/Sheet/JSON 节点。
- **来源追问**：`citationToContextReference` 将 citation 转为统一 `ContextReference`（artifact 含 `runId`/`version`/`locator`，execution 含 `runId`+`locator.nodeId/invocationId/attempt`）；缺少必要标识返回 `null`，不构造伪引用；发送复用现有 `references` 校验链路与只读 `explain` 意图。
- **推荐追问契约**：`SuggestedFollowupSchema`（`id`/`label`≤60/`prompt`≤400/`intent`/`references?`），`sanitizeSuggestedFollowups` 逐条校验、去空、按标签/问题去重并限制最多 3 条；`MessageSchema` 与 `MessageDto` 增加 `suggestedFollowups`（旧消息缺省为空，无需迁移）。
- **异步生成与执行确认**：回答完成后服务端以最终回答 + 真实 Run 结果确定性生成推荐追问并异步写入 `messages.metadata.suggestedFollowups`，通过 `message.updated` 推送；生成失败静默降级不影响原回答，不调用模型、不启动工作流。`SendMessageRequest` 增加 `confirmed?`：`intent=execute` 未携带 `confirmed=true` 时服务端返回 400，前端执行类推荐追问必须经确认弹窗后发送。

- 主 Agent 与 Workflow 工具边界：见 [main-agent.ts](../../packages/agent-protocol/src/main-agent.ts)、[workflow-tool.adapter.ts](../../apps/backend/src/modules/workflow-tool.adapter.ts)、[conversations.service.ts](../../apps/backend/src/modules/conversations.service.ts)。从发布 DSL 派生 schema，缺参澄清，Run 异步启动返回标识，业务副作用由后端校验；主 Agent 外部 session 仅作协议映射。Run digest 有界，详情按需读，唤醒不重复外部副作用。用户会话与 Workflow Run 独立，不将闲聊强制转换为 Run。
