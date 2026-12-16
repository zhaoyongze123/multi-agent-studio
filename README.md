# Multi-Agent Studio

企业级多智能体可视化协作工作台（工程化 PoC 与生产演进底座）。

## 架构概览

- **Build（流程构建）**：基于 React Flow 13 + ELK.js + CodeMirror 6 + 共享 `workflow-dsl` / `variable-engine` 实现画布编排、变量引用、任务指令模板与静态校验。
- **Run（持久化执行）**：基于 NestJS 11 + DBOS Transact + PostgreSQL + FEEL (`feelin`) 解释执行动态工作流，支持并行汇聚、有限次返工循环、`DBOS.recv` 人工挂起恢复与 SSE 实时推送。
- **Observe（实时监控与回放）**：基于统一 `ExecutionEvent` 事件流（单调递增 `seq`）实现断线重连补偿、节点 Inspector 与时间轴回放（不重调任何 Agent）。
- **Agent Protocol**：通过 `AgentAdapter` 隔离外部 Agent Runtime，当前使用独立 `agent-test-service`（`@a2a-js/sdk`）验证真实 A2A 协议通信，并保留 `WorkbenchAgentAdapter` 等待平台能力开放。

## 快速开始

```bash
# 1. 启动 PostgreSQL
docker compose up -d postgres

# 2. 安装依赖与构建共享包
pnpm install
pnpm build

# 3. 运行单元测试
pnpm test

# 4. 运行端到端集成测试（需 PostgreSQL 就绪）
pnpm test:integration
```

## 工程治理（开发前必读）
[AGENTS.md](AGENTS.md) · [六层设计系统](docs/design-system/README.md) · [后端架构](docs/architecture/backend-architecture.md) · [执行契约](docs/contracts/execution-reliability.md) · [治理覆盖矩阵](docs/standards/governance-matrix.md)。当前仍是工程化 PoC，Workbench 真实平台与生产权限未验收。固定演示环境见 [开发部署](docs/operations/dev-and-deployment.md)。
