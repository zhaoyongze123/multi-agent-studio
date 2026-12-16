# Multi-Agent Studio 项目特有工程红线（Project Redlines）

以下 10 条红线适用于所有开发人员与 Coding Agent，违反任意一条即视为架构阻塞缺陷：

1. **业务 DSL 与画布/引擎解耦**：工作流定义必须独立于 `@xyflow/react` 和 DBOS；画布只做投影，引擎只做通用 DSL 解释。
2. **前后端共享契约**：DSL 校验、变量作用域解析、FEEL 表达式与事件归约器必须由 `packages/*` 单一源提供，禁止前后端各自维护一套逻辑。
3. **DBOS 确定性执行与禁打包**：后端严禁使用 Webpack/esbuild 打包 DBOS 代码；Workflow 主体函数必须保持确定性，所有外部 I/O、DB 写入、时间/随机数必须封装在 `DBOS.runStep` / `DBOS.reserveStep` 中。
4. **远程调用幂等保护**：所有对外部 Agent 与外部业务系统（如审批发起）的副作用调用，必须携带确定性 `idempotencyKey`（同一逻辑副作用操作跨技术重试稳定；不同业务执行明确区分），防止故障恢复重放造成重复单据。
5. **Session 隔离与并发控制**：Workbench/A2A `sessionCode` 必须经 `SessionManagerService` 按策略绑定并持锁执行，严禁并行分支无锁写入同一会话。
6. **业务返工与技术重试分离**：业务循环返工（独立业务 execution/循环轮次）与网络超时技术重试（`node_attempts`）严格分表记录，不得混淆。
7. **真实后端事件驱动**：前端运行态与连线动效必须由后端 SSE 真实 `ExecutionEvent` 驱动，**严禁**使用 `setTimeout` 或前端定时器伪造流转。
8. **历史回放零外部执行**：`Replay` 模式只能通过 `reduceExecutionEvents` 归约历史事件重建状态，**严禁**重新调用任何 Agent 或产生副作用。
9. **禁止引擎硬编码客户业务**：`apps/backend/src/runtime/` 中严禁出现任何特定客户批次号（如 `BATCH-2026-001`）、特定测试 Agent ID 或硬编码业务分支。
10. **测试服务与 Workbench 边界隔离**：`apps/agent-test-service` 严禁被 `apps/backend` 或 `apps/frontend` 源码直接导入；不得编造未在 `@basilos-ai/workbench-sdk` 中证实的平台接口。

补充：前端通用页面也不得硬编码客户业务 ID、批次或结果字段；Live/Replay 必须绑定执行版本；Session 默认节点隔离；生产未获真实授权不得开放。详见 [执行可靠性](../contracts/execution-reliability.md)。
