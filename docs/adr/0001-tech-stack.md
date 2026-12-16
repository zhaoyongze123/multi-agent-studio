# ADR 0001: Multi-Agent Studio 技术栈选型与工程基线

- **状态**：已定版（Phase 0 兼容实测中）
- **日期**：2026-12-16

## 决策内容

1. **全栈 TypeScript Monorepo (`pnpm` Workspaces)**：前后端共享 `workflow-dsl`、`variable-engine`、`expression-engine`、`contracts`、`agent-protocol`。
2. **前端**：React 19 + Vite + Tailwind CSS 4 + `shadcn/ui` (Radix UI) + `@xyflow/react@13` + Zustand 5 + TanStack Query + ELK.js + CodeMirror 6 + Motion。
   - 放弃 FlowGram Free Layout 作为默认方案，避免 Semi Design 冲突与内部状态覆写复杂度，优先保证四模式画布复用与高频运行态性能。
3. **后端**：Node.js 24+ + NestJS 11 (Express) + Drizzle ORM + PostgreSQL + Zod + CASL + `@bpmn-io/feelin` + Ajv + Pino。
   - 放弃 SQLite，采用 PostgreSQL 支撑并发写入、行锁、JSONB 检索与持久化检查点。
   - 暂不引入 Redis、Kafka、BullMQ、MongoDB、向量数据库。
4. **持久化工作流引擎**：DBOS Transact (`@dbos-inc/dbos-sdk`) + 自定义动态 DSL 解释器。
   - 保持 NestJS 模块化单体部署，无需额外维护 Temporal/Restate 独立集群。
5. **Agent 通信协议**：`@a2a-js/sdk`（A2A 标准协议）+ `@basilos-ai/workbench-sdk`（平台鉴权与后续接入）。

## Phase 0 重点实测项

- `@dbos-inc/dbos-sdk` 在 NestJS 11 + PostgreSQL 下的动态 DSL 解释、并行汇聚、`DBOS.recv/send` 人工挂起恢复与重启恢复。
- `@a2a-js/sdk` Server/Client 流式通信与 Agent Card 发现。
- `@xyflow/react@13` 与 React 19 + Tailwind CSS 4 + Zustand 5 的构建与运行兼容性。
