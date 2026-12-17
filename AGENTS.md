# AGENTS.md — Multi-Agent Studio

> 本文件为 Multi-Agent Studio 工程化 Monorepo 的强制约束入口。任何开发人员或 Coding Agent 修改代码前必须先阅读本文件与相关规范文档。

## 1. 必读文档索引与阅读顺序
1. **产品与角色边界（Product Architecture & RBAC）**：`docs/product/product-spec.md`、`docs/product/product-architecture.md`、`docs/product/user-roles.md`、`docs/product/information-architecture.md`、`docs/product/user-journeys.md`
2. **交互设计与页面蓝图（Design Engineering）**：`docs/design/app-shell.md`、`docs/design/interaction-patterns.md`、`docs/design/page-blueprints.md`、`docs/design/state-patterns.md`
3. **系统与数据库架构**：`docs/architecture/system-architecture.md`
4. **核心业务契约**：`docs/contracts/core-contracts.md`、`docs/contracts/workbench-platform-gaps.md`
5. **技术基线与工程规范**：`docs/standards/technology-standards.md`、`docs/standards/engineering-standards.md`、`docs/standards/git-standards.md`
6. **项目红线**：`docs/standards/project-redlines.md`
7. **质量与产品验收（Product / UX / Visual Gate）**：`docs/quality/ux-audit-baseline.md`、`docs/quality/product-acceptance.md`、`docs/quality/ux-acceptance.md`、`docs/quality/visual-regression.md`
8. **决策记录与运维**：`docs/adr/0001-tech-stack.md`、`docs/adr/0002-reuse-and-governance.md`、`docs/adr/0004-dual-portal-and-conversation-domain.md`、`docs/operations/dev-and-deployment.md`

## 多层治理与作用域（强制）
- 前端：先读 [六层设计系统 L1–L6](docs/design-system/README.md)、[Pattern-first 复用规范](docs/design-system/reuse-policy.md)、[主题规范](docs/design-system/theme-spec.md)、[资产登记表](docs/design-system/asset-registry.json)、[验收矩阵](docs/design-system/acceptance-matrix.md) 与对应 [领域专项](docs/design-system/domain-patterns/README.md)。
- Pattern-first 强制规则：先查 `asset-registry.json` 与 `shadcn-admin` / `shadcn/ui` Registry / AI Elements 成熟源码，再决定是否自研；禁止看截图手写同类通用布局、表格、侧栏或面板。
- 后端：[职责与依赖](docs/architecture/backend-architecture.md)、[执行可靠性](docs/contracts/execution-reliability.md)、[安全与生产就绪](docs/standards/security-standards.md)。
- 全仓：[测试规范](docs/standards/testing-standards.md)、[治理覆盖矩阵](docs/standards/governance-matrix.md)、[ADR 0003](docs/adr/0003-layered-governance.md)。
- 局部规则：[frontend](apps/frontend/AGENTS.md)、[backend](apps/backend/AGENTS.md)、[packages](packages/AGENTS.md)、[test agent](apps/agent-test-service/AGENTS.md)。进入目录先读对应规则，局部规则不能放宽全局红线。
- 非琐碎变更：Issue 明确用户目标/验收/失败边界 → 检查现有/成熟能力 → L6–L1 设计或后端契约 → 实现 → 自动化与真实操作 → PR 证据及独立审查。Issue/PR 是唯一任务/验收记录；单人开发不得冒充独立审批。
- 安全与业务正确性优先，当前代码不是规范权威；规则冲突应修订权威文件和 ADR，不静默绕过。
 
## 2. 技术基线速查（严禁擅自引入重叠技术）
- **前端**：React 19 + Vite 6 + TypeScript + Tailwind CSS 4 + `shadcn/ui` (Radix UI) + Lucide React + Motion + `@xyflow/react@13` + `elkjs` + CodeMirror 6 + Zustand 5 + TanStack Query/Table + React Hook Form + Zod。**禁止 Ant Design / Semi Design / FlowGram**。
- **后端**：Node.js 24+ + NestJS 11 (Express) + PostgreSQL + Drizzle ORM/Kit + DBOS Transact 5.8 + `@bpmn-io/feelin` + Ajv + Zod + CASL + `@a2a-js/sdk@1.3` + `@basilos-ai/workbench-sdk` + Pino + OpenTelemetry。**禁止 SQLite / MongoDB / Redis（非必要）/ Webpack 打包后端**。

## 3. 成熟能力 4 级复用原则（开发前必查）
每次新增功能前必须依次核查：
1. 当前项目 `packages/*` 与 `apps/frontend/src/components/` 是否已有可复用实现；
2. 已引入框架（React Flow / CodeMirror 6 / DBOS / Drizzle / Ajv / Zod）是否原生提供；
3. 参考项目（`oa-approval`、`workbench-sdk`）是否已有成熟工程模式；
4. 主流开源生态是否有兼容且维护良好的方案（重大新增依赖须记录 ADR）。

## 4. 模块边界与项目红线（部分由静态门禁强制，见治理覆盖矩阵）
1. `packages/*` 保持纯 ESM 同构，严禁 `node:*`、DOM 或框架依赖。
2. `apps/backend/src/runtime/` 保持通用 DSL 解释器，严禁硬编码客户批次号或测试 Agent ID。
3. `apps/agent-test-service` 与生产代码彻底隔离，严禁在 `apps/backend` 或 `apps/frontend` 中直接导入。
4. DBOS 严禁使用 bundler 打包；所有外部 I/O 封装在 `DBOS.runStep`/`DBOS.reserveStep` ；副作用操作的幂等 key 跨同一逻辑操作重放稳定，参见执行可靠性契约。
5. 业务返工（`node_executions`）与技术重试（`node_attempts`）分表隔离；`SessionManagerService` 强制加锁隔离。
6. 前端运行态由后端 SSE（`execution_events` 单调 `seq`）驱动，严禁 `setTimeout` 伪造；历史回放零外部调用。
7. 严禁编造未在 `@basilos-ai/workbench-sdk` 证实的 Workbench 接口。

## 5. 标准开发与验收流程（产品工程 + 设计工程闭环）
1. **产品与角色定义**：先确认目标角色权限边界（`docs/product/user-roles.md`）与信息架构归属（`docs/product/information-architecture.md`）。
2. **交互模式与页面蓝图**：对照 `docs/design/app-shell.md`、`docs/design/interaction-patterns.md` 与 `docs/design/page-blueprints.md`，优先复用 L3/L4 成熟交互范式与 L1/L2 组件。
3. **契约与实现**：修改共享契约优先在 `packages/*` 完成并补充 Vitest 单测；后端数据表变更同步 `apps/backend/src/db/schema.ts`、`bootstrap.ts` 与迁移。
4. **三重产品与工程验收**：
   - **Product Gate**（`docs/quality/product-acceptance.md`）：角色权限隔离、导航一致性、完整业务闭环。
   - **UX Gate**（`docs/quality/ux-acceptance.md`）：六类状态覆盖、双向联动、键盘可访问性、`pnpm lint:design`。
   - **Visual Gate**（`docs/quality/visual-regression.md`）：Playwright 真实浏览器多视口/暗黑模式布局断言与截图目视核对。

## 6. 强制质量门禁（严禁降低规则或跳过测试）
```bash
pnpm check:all         # build → typecheck → lint/arch/design/governance → test
pnpm test:integration  # 真实 PostgreSQL + DBOS + A2A 端到端集成测试
pnpm test:e2e          # Playwright 真实浏览器验收（需 pnpm env:start 运行中）
```
- 汇报测试结果时，必须严格区分**真实基础设施验证**、**A2A 测试服务验证**与**Workbench 待开放能力**。
