# AGENTS.md — Multi-Agent Studio

> 本文件为 Multi-Agent Studio 工程化 Monorepo 的强制约束入口。任何开发人员或 Coding Agent 修改代码前必须先阅读本文件与相关规范文档。

## 1. 必读文档索引与阅读顺序
1. **产品与业务边界**：`docs/product/product-spec.md`
2. **系统与数据库架构**：`docs/architecture/system-architecture.md`
3. **核心业务契约**：`docs/contracts/core-contracts.md`、`docs/contracts/workbench-platform-gaps.md`
4. **技术基线与工程规范**：`docs/standards/technology-standards.md`、`docs/standards/engineering-standards.md`、`docs/standards/git-standards.md`
5. **项目红线**：`docs/standards/project-redlines.md`
6. **决策记录与运维**：`docs/adr/0001-tech-stack.md`、`docs/adr/0002-reuse-and-governance.md`、`docs/operations/dev-and-deployment.md`

## 2. 技术基线速查（严禁擅自引入重叠技术）
- **前端**：React 19 + Vite 6 + TypeScript + Tailwind CSS 4 + `shadcn/ui` (Radix UI) + Lucide React + Motion + `@xyflow/react@13` + `elkjs` + CodeMirror 6 + Zustand 5 + TanStack Query/Table + React Hook Form + Zod。**禁止 Ant Design / Semi Design / FlowGram**。
- **后端**：Node.js 24+ + NestJS 11 (Express) + PostgreSQL + Drizzle ORM/Kit + DBOS Transact 5.8 + `@bpmn-io/feelin` + Ajv + Zod + CASL + `@a2a-js/sdk@1.3` + `@basilos-ai/workbench-sdk` + Pino + OpenTelemetry。**禁止 SQLite / MongoDB / Redis（非必要）/ Webpack 打包后端**。

## 3. 成熟能力 4 级复用原则（开发前必查）
每次新增功能前必须依次核查：
1. 当前项目 `packages/*` 与 `apps/frontend/src/components/` 是否已有可复用实现；
2. 已引入框架（React Flow / CodeMirror 6 / DBOS / Drizzle / Ajv / Zod）是否原生提供；
3. 参考项目（`oa-approval`、`workbench-sdk`）是否已有成熟工程模式；
4. 主流开源生态是否有兼容且维护良好的方案（重大新增依赖须记录 ADR）。

## 4. 模块边界与项目红线（由 `pnpm lint:arch` / `pnpm lint:design` 自动强制）
1. `packages/*` 保持纯 ESM 同构，严禁 `node:*`、DOM 或框架依赖。
2. `apps/backend/src/runtime/` 保持通用 DSL 解释器，严禁硬编码客户批次号或测试 Agent ID。
3. `apps/agent-test-service` 与生产代码彻底隔离，严禁在 `apps/backend` 或 `apps/frontend` 中直接导入。
4. DBOS 严禁使用 bundler 打包；所有外部 I/O 封装在 `DBOS.runStep`/`DBOS.reserveStep` 并带 `idempotencyKey`。
5. 业务返工（`node_executions`）与技术重试（`node_attempts`）分表隔离；`SessionManagerService` 强制加锁隔离。
6. 前端运行态由后端 SSE（`execution_events` 单调 `seq`）驱动，严禁 `setTimeout` 伪造；历史回放零外部调用。
7. 严禁编造未在 `@basilos-ai/workbench-sdk` 证实的 Workbench 接口。

## 5. 标准开发与验收流程
1. 修改共享契约优先在 `packages/*` 完成并补充 Vitest 单测。
2. 后端数据表变更须同步 `apps/backend/src/db/schema.ts`、`bootstrap.ts` 与 Drizzle 迁移。
3. 前端界面须满足 `pnpm lint:design` 检查，并通过 Playwright 真实浏览器端到端验收与截图目视核对。

## 6. 强制质量门禁（严禁降低规则或跳过测试）
```bash
pnpm check:all         # typecheck + lint + lint:arch + lint:design + build + test
pnpm test:integration  # 真实 PostgreSQL + DBOS + A2A 端到端集成测试
pnpm test:e2e          # Playwright 真实浏览器验收（需 pnpm env:start 运行中）
```
- 汇报测试结果时，必须严格区分**真实基础设施验证**、**A2A 测试服务验证**与**Workbench 待开放能力**。
