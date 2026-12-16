# Multi-Agent Studio 工程开发规范（Engineering Standards）

## 1. 成熟能力复用强制原则

开发任何新功能前，必须按以下 **4 级优先级** 依次检查，禁止重复造轮子：

1. **当前项目已有实现**：优先复用 `packages/*`（DSL、变量解析、FEEL、事件归约器、Agent 协议）与 `apps/frontend/src/components/`。
2. **已引入框架/组件库能力**：优先使用 React Flow 内置控制/MiniMap/连线原语、CodeMirror 6 补全插件、ELK.js、DBOS Step/Recv/Send、Drizzle Query、Ajv/Zod 原生能力。
3. **团队已有资产**：参考 `oa-approval` 的设计系统规范（Tailwind v4 语义 Token、Radix/shadcn 复合组件、Drizzle 迁移规范、CASL ACL 模式）与 `workbench-sdk` 的网关验签与委托模式。
4. **主流开源生态**：仅在前三者无法满足时评估引入，必须核查维护状态、MIT/Apache 许可证、React 19 / Node 24 兼容性与依赖体积，重大引入需记录 ADR。

**严禁**：对已有成熟组件做无意义套壳封装、在多处复制相同校验/状态逻辑、或自研已由基线覆盖的基础设施。

## 2. 通用代码与模块边界规范

- TypeScript 严格模式（`strict: true`、`noUncheckedIndexedAccess: true`），禁止使用 `any`（ESLint 强制 `error`）。
- 共享包 `packages/*` 保持 100% 纯 ESM 同构，严禁引入 `node:*` 或 DOM API。
- 禁止循环依赖；Controller 仅负责参数校验、鉴权与响应映射，业务与状态机逻辑下沉至 Service / Runtime。

## 3. 前端与 UI/UX 规范

- 全站使用 Tailwind CSS v4 语义化 CSS 变量（`--background`、`--foreground`、`--card`、`--border`、`--primary`），禁止硬编码视觉颜色与 `border-black`。
- 表格、分页、筛选、抽屉、弹窗、滑块、选择器逐步统一使用 `shadcn/ui`（Radix UI）+ TanStack Table 复合组件。
- 页面标题下不加多余解释性小字；保持业务友好的中文文案，不向普通业务用户暴露内部节点 ID 或原始异常堆栈。
- 动效克制：仅正在运行的节点与正在流转的连线展示动效，已完成/静态元素禁止持续闪烁。

## 4. 后端、API、数据库与安全规范

- **API 契约**：所有请求/响应使用 Zod 校验；SSE 接口必须设置 `id: <seq>` 并支持 `Last-Event-ID` / `afterSeq` 断线补偿。
- **数据库**：`apps/backend/src/db/schema.ts` 为唯一 Schema 真相源；新增字段或表结构需通过 `drizzle-kit generate` 生成正式迁移并保持 `bootstrap.ts` 同步。
- **安全**：生产环境严禁启用测试 Agent 或开发旁路；所有外部用户输入不得直接拼接进 FEEL 表达式或 SQL；日志禁止输出密钥与敏感业务全文。

## 5. 测试与 Code Review 规范

- **测试金字塔**：`packages/*` 单元契约测试（Vitest）→ 真实 PostgreSQL + DBOS + A2A 集成测试（`pnpm test:integration`）→ Playwright 真实浏览器 E2E（`pnpm test:e2e`，含截图验收）。
- **禁止虚假全绿**：不允许通过降低 ESLint/TS 规则、删除断言或 `skip` 失败用例来通过门禁。
- **Code Review 必查项**：模块边界、幂等键覆盖、Session 并发锁、错误处理与日志字段、是否违反项目红线。

## 6. 分层治理与验收权威
- 前端六层规则见 [design-system](../design-system/README.md)；后端职责见 [backend-architecture](../architecture/backend-architecture.md)；执行语义见 [execution-reliability](../contracts/execution-reliability.md)。
- [testing-standards](testing-standards.md)、[security-standards](security-standards.md)、[governance-matrix](governance-matrix.md) 定义门禁、真实覆盖与限制。不得把规范中的要求当作现有实现。
- 正式迁移为生产唯一 schema 变更路径；bootstrap 仅限隔离开发初始化。生产禁止自动清理演示记录。
