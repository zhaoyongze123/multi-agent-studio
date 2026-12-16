# Multi-Agent Studio 系统架构设计

## 1. 四层解耦架构

1. **前端表现层（`apps/frontend`）**：React 19 + Vite 6 + Tailwind CSS 4 + `@xyflow/react@13` + Zustand 5 + TanStack Query v5 + ELK.js + CodeMirror 6。
2. **应用与事件网关层（`apps/backend`）**：NestJS 11 模块化单体（REST + SSE），负责工作流版本管理、事件落库与断线补发（`Last-Event-ID` / `afterSeq`）、人工待办与权限边界。
3. **持久化编排引擎层（`apps/backend/src/runtime`）**：DBOS Transact 5.8 + 通用 `WorkflowInterpreter` + `SessionManagerService` + `@studio/expression-engine`（FEEL）+ `@studio/variable-engine`。
4. **Agent 协议适配层（`apps/backend/src/adapters`）**：通过 `AgentAdapter` 隔离外部 Agent Runtime：
   - `A2AAgentAdapter`：基于 `@a2a-js/sdk@1.3.0` 对接独立测试服务或外部 A2A Agent。
   - `WorkbenchAgentAdapter`：仅保留接口骨架并显式抛出 `NotImplementedException`，待平台开放对应 API 后接入。

## 2. 前端四模式共享画布架构

`Design`、`Debug`（设计待补齐）、`Live`、`Replay` 共享同一套 [WorkflowCanvas.tsx](../../apps/frontend/src/components/graph/WorkflowCanvas.tsx)：

- **Topology State**：由 `WorkflowDSL` 投影为 React Flow 节点与连线。
- **Runtime Telemetry Store（Zustand 5）**：按 `nodeId` / `edgeId` 索引运行状态；[WorkflowNodeCard.tsx](../../apps/frontend/src/components/graph/WorkflowNodeCard.tsx) 使用 `React.memo` 并只订阅自身 `nodeId` 切片，避免流式输出导致整图重渲染。
- **Replay Mode**：直接将历史 `execution_events` 通过共享纯函数 `reduceExecutionEvents` 归约为任意游标时刻的 `RunSnapshot`，不触发任何外部 Agent 调用。

## 3. 数据库架构（PostgreSQL 双库逻辑隔离）

- **Studio 业务库（`DATABASE_URL`）**：11 张核心表（定义于 [schema.ts](../../apps/backend/src/db/schema.ts)）：
  - `workflows`、`workflow_versions`（不可变发布快照）
  - `workflow_runs`、`node_executions`（按 `(run_id, node_id, attempt)` 唯一，记录业务执行轮次）、`node_attempts`（记录技术重试与 `idempotencyKey`）
  - `execution_events`（按 `(run_id, seq)` 唯一索引）、`execution_snapshots`（聚合快照）
  - `session_bindings`（按 `(scope_key, agent_id)` 唯一，含并发锁租约）
  - `artifacts`、`human_tasks`、`agent_registry`
- **DBOS System DB（`DBOS_SYSTEM_DATABASE_URL`）**：由 `@dbos-inc/dbos-sdk` 独立管理工作流检查点、Step 缓存与 `DBOS.recv/send` 消息状态。

## 4. 正式产品治理
前端采用 [六层设计系统](../design-system/README.md)；后端采用 [职责与依赖治理](backend-architecture.md)。此架构图描述基础实现与目标，不能据此声称完整权限、多实例、断线无丢失或所有 Debug 能力已经验证。详见 [治理覆盖](../standards/governance-matrix.md)。
