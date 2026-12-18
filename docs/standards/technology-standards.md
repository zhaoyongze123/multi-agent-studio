# 技术基线锁定规范（Technology Standards）

> 依据当前仓库 `package.json` 与 `pnpm-lock.yaml` 锁定版本制定。新增依赖、替换技术或改变核心架构必须有明确依据并记录 ADR。

## 1. 前端技术基线

| 技术领域 | 锁定选型与当前版本 | 职责边界 | 状态 | 禁止事项 |
| :--- | :--- | :--- | :--- | :--- |
| 语言与运行 | TypeScript `^5.9.3` / React `^19.1.0` | 全站前端与组件开发 | 已锁定接入 | 禁止 JS 无类型业务代码 |
| 构建工具 | Vite `^6.3.0` | 开发服务与生产构建 | 已锁定接入 | 禁止切换 Webpack/Parcel |
| 样式与组件 | Tailwind CSS `^4.1.0` + `shadcn/ui` + Radix UI + Lucide React `^0.511.0` + Motion `^12.9.2` | 语义化 Design Token 与基础/复合组件 | Tailwind/Lucide/Motion 已有依赖；shadcn/ui、Radix 组件体系待接入 | **禁止引入 Ant Design、Semi Design、MUI** |
| 画布与布局 | `@xyflow/react@^13.1.0` + `elkjs@^0.12.2` | 四模式共享画布与复杂 DAG/回边自动布局 | 已锁定接入 | **禁止引入 FlowGram 或自研 SVG 画布替代** |
| 指令编辑器 | CodeMirror 6（`@codemirror/view@^6.36.5` / `state` / `autocomplete`） | 任务指令与 `{{` 变量自动补全 | 已锁定接入 | 禁止引入 Monaco/Quill 做简单指令框 |
| 状态管理 | Zustand `^5.1.0` + TanStack Query `^5.76.0` | 运行态/画布态 vs 服务端缓存 | 已锁定接入 | 禁止将高频 SSE 流直接塞入 React Flow 顶层 state |
| 表格与表单 | TanStack Table + React Hook Form + Zod `3.25.76` | 列表分页筛选与属性表单校验 | 纳入基线（待页面扩展接入） | 禁止引入 RJSF 或自写原生 `<table>` |

## 2. 后端与数据技术基线

| 技术领域 | 锁定选型与当前版本 | 职责边界 | 状态 | 禁止事项 |
| :--- | :--- | :--- | :--- | :--- |
| 运行与框架 | Node.js `>=24` + NestJS `^11.1.0` (`@nestjs/platform-express`) | 模块化单体、REST API、SSE | 已锁定接入 | **禁止使用 Webpack/esbuild 打包后端（DBOS 约束）** |
| 数据库与 ORM | PostgreSQL（本地 PG16 / 容器基线 `postgres:17-alpine`）+ Drizzle ORM `^0.45.4` + Drizzle Kit `^0.31.1` | 业务数据 + JSONB + 迁移管理 | 已锁定接入 | **禁止使用 SQLite 或引入 MongoDB/Redis/Kafka** |
| 持久化执行 | `@dbos-inc/dbos-sdk@^5.8.0` | 持久化工作流、Step 检查点、`recv/send` 挂起恢复 | 已锁定接入 | 禁止自研定时轮询队列替代 DBOS |
| 表达式与校验 | `@bpmn-io/feelin@^7.2.0` + Zod `3.25.76` + Ajv `^8.17.1` | FEEL 条件求值、DSL 校验、JSON Schema 输出校验 | 已锁定接入 | 禁止引入 CEL/JEXL 或 `eval`/`new Function` |
| 协议与平台接入 | `@a2a-js/sdk@^1.3.0` + `@basilos-ai/workbench-sdk` | A2A 1.0 通信与 Workbench 网关集成 | A2A 已接入；Workbench SDK 待平台开放 | 禁止编造未开放 Workbench 接口 |
| 权限与可观测 | CASL + Pino `^9.6.0` + OpenTelemetry | 对象级 ACL、结构化日志与链路追踪 | Pino 已引入；CASL/OTel 纳入基线待接入 | 禁止在日志中打印密钥或完整请求体 |

## 3. 工程化基线

- **Monorepo**：`pnpm@11.1.2` Workspaces（`packages/*` 纯 ESM 同构）。
- **代码与质量**：ESLint `^10.16.0`（`no-explicit-any: error`）+ Prettier `^3.5.3` + TypeScript `strict: true` + `noUncheckedIndexedAccess: true`。
- **测试与容器**：Vitest `^3.2.0` + Playwright `^1.66.0` + Testcontainers（纳入基线）+ Docker Compose + GitHub Actions。

- React Router、Sonner、Storybook：纳入正式产品基线，待实际接入；不因列入规范而视为已实现。Dependency Cruiser、Knip、Gitleaks、Semgrep、Testcontainers：按治理覆盖矩阵评估并落实，避免重复检查。
- 版本范围仅表示 manifest，精确版本以 pnpm-lock.yaml 为准。技术复用核查维护状态、安全、许可证及兼容性，不为新功能重复引入同类技术。

## 4. 隔离测试服务特有基线

- `@openai/agents-core@0.23.2` + `@openai/agents-openai@0.23.2` + SDK peer Zod 4：仅限 `apps/agent-test-service` 的可选真实 Agent 模式；不改变共享契约或生产引擎。详见 [ADR 0006](../adr/0006-isolated-agent-sdk-runtime.md)。
