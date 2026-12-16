# 核心业务契约规范（Core Contracts）

> 所有核心契约由 `packages/*` 纯 ESM 同构包定义，前后端共用单一事实来源（SSOT）。

## 1. Workflow DSL（`@studio/workflow-dsl`）
- **文件**：[schema.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/workflow-dsl/src/schema.ts)、[validator.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/workflow-dsl/src/validator.ts)
- **一级节点（9 类）**：`start`、`agent`、`supervisor`、`condition`、`parallel`、`loop`、`human`、`subflow`、`end`。
- **静态校验**：唯一 `start`、至少 1 个 `end`、全节点可达性、无界环路拦截（必须为显式 `loop` 或带 `maxReworkCount` 的 `isRework` 边）、引用节点存在性与非自引用校验。

## 2. Variable Mapping（`@studio/variable-engine`）
- **文件**：[index.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/variable-engine/src/index.ts)
- **稳定引用**：通过不可变 `nodeId`（如 `nd_calc.output.dataRevision`）引用上游输出，节点显示标题（`label`）修改不破坏引用。
- **作用域解析**：`resolveAvailableVariables(dsl, targetNodeId)` 沿控制流反向遍历祖先节点，并包含指向当前节点的 `isRework` 返工来源（用于引用维护反馈）。

## 3. Task Instruction Template
- `BindingExpr(template)` 支持 `{{token}}` 变量插值，运行时由 `renderInstructionTemplate` 渲染；大体积产物通过 `artifactBindings` 引用传递，禁止直接拼接进 Prompt 正文。
- 远程 Agent 结构化输出由 `A2AAgentAdapter` 基于节点 `outputSchema` 使用 `Ajv` 校验。

## 4. Agent Invocation（`@studio/agent-protocol`）
- **文件**：[index.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/agent-protocol/src/index.ts)
- 统一 `AgentAdapter` 接口（`listAgents`、`invoke`），请求强制携带 `idempotencyKey`、`sessionCode`、`runId`、`nodeId`、`attempt`、`timeoutMs`。

## 5. Session Management（`SessionManagerService`）
- 支持 4 种策略：`new_per_attempt`、`reuse_within_run`、`reuse_by_key`、`inherit_workspace`。
- 通过 `session_bindings` 持久化映射及 `withSessionLock` 串行化并发写入保护，映射 A2A `contextId` ↔ `sessionCode`。

## 6. Execution Events & Snapshot（`@studio/contracts`）
- **文件**：[events.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/contracts/src/events.ts)、[reducer.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/contracts/src/reducer.ts)
- 每个事件包含 `eventId`、`runId`、严格单调递增 `seq`、`timestamp`、`nodeId`、`attempt`、`branchKey`、`type`、`payload`。
- SSE 推送附带 `id: <seq>`，断线重连通过 `Last-Event-ID` 或 `afterSeq` 从 `execution_events` 补发增量，前端 `reduceExecutionEvent` 按 `event.seq <= prev.appliedSeq` 幂等去重。

## 7. Artifact Reference
- 运行产物落库 `artifacts` 表（`id`、`run_id`、`node_id`、`attempt`、`name`、`mime_type`、`size_bytes`、`version`），事件仅传递轻量 `ArtifactRefDto`。
