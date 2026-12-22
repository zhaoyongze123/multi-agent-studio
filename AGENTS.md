# AGENTS.md — Multi-Agent Studio

> 本文件是 Multi-Agent Studio 的强制工程约束入口。任何开发人员或 Coding Agent 在修改代码前，必须阅读本文件及目标目录的局部规则。规则适用于新增功能、缺陷修复、重构和 AI 生成代码。

## 1. 必读文档索引与阅读顺序

1. **产品、角色与生命周期（L6）**：`docs/product/product-spec.md`、`docs/product/entity-lifecycle.md`、`docs/product/user-roles.md`、`docs/design-system/product-design-contract.md`
2. **页面级 UX 契约与六层设计系统（L1–L5）**：`docs/design-system/README.md`、`docs/design-system/motion-system.md`、`docs/design-system/interaction-patterns.md`、`docs/design-system/chat-ux-contract.md`、`docs/design-system/responsive-design-spec.md`、`docs/design-system/page-specs/app-shell.md`、`docs/design-system/page-specs/workflows.md`、`docs/design-system/page-specs/applications.md`、`docs/design-system/page-specs/portal-chat.md`、`docs/design-system/page-specs/users.md`、`docs/design-system/page-specs/dashboard.md`
3. **前端复用与能力归属**：`docs/design-system/reuse-policy.md`、`docs/design-system/capability-ownership.json`、`docs/design-system/asset-registry.json`
4. **系统与数据库架构**：`docs/architecture/system-architecture.md`、`docs/architecture/backend-architecture.md`、`docs/architecture/conversation-orchestration-design.md`
5. **核心业务契约**：`docs/contracts/core-contracts.md`、`docs/contracts/workbench-platform-gaps.md`、`docs/contracts/execution-reliability.md`
6. **技术基线与需求追踪**：`docs/standards/technology-standards.md`、`docs/standards/engineering-standards.md`、`docs/standards/requirements-traceability.md`、`docs/standards/git-standards.md`
7. **项目红线、测试与治理**：`docs/standards/project-redlines.md`、`docs/standards/testing-standards.md`、`docs/standards/governance-matrix.md`
8. **决策记录与运维**：`docs/adr/0001-tech-stack.md`、`docs/adr/0002-reuse-and-governance.md`、`docs/adr/0004-dual-portal-and-conversation-domain.md`、`docs/adr/0005-assistant-ui-and-message-parts.md`、`docs/adr/0006-isolated-agent-sdk-runtime.md`、`docs/adr/0007-main-agent-conversation-orchestration.md`、`docs/operations/dev-and-deployment.md`

## 2. 多层治理与作用域（强制）

- **前端**：先读六层设计系统、[Pattern-first 复用规范](docs/design-system/reuse-policy.md)、[能力归属表](docs/design-system/capability-ownership.json)、主题规范、资产登记表、验收矩阵及对应领域专项。涉及交互设计与动效实现/审查时，必须按需加载 [motion-design Skill](.agents/skills/motion-design/SKILL.md) 与官方 [motion-animate Skill](.agents/skills/motion-animate/SKILL.md)，禁止脱离设计模式目录随意手写动画。
- **后端**：先读职责与依赖、执行可靠性、安全与生产就绪规范；不得将前端技术选型套用到后端。
- **全仓**：遵守测试规范、治理覆盖矩阵及 ADR 0003。
- **局部规则**：进入 `apps/frontend`、`apps/backend`、`packages`、`apps/agent-test-service` 前，必须阅读对应 `AGENTS.md`；局部规则不得放宽全局红线。
- **非琐碎变更**：Issue 明确用户目标/验收/失败边界 → 复用审查 → L6–L1 设计或后端契约 → 实现 → 自动化与真实操作 → PR 证据及独立审查。Issue/PR 是任务和验收记录；不得将同一 Agent 的自检描述为独立审批。
- 安全与业务正确性优先；当前代码不是规范权威。规则冲突必须修订权威文件和 ADR，不得静默绕过。

## 3. 技术基线（严禁擅自引入重叠技术）

- **前端**：React 19 + Vite 6 + TypeScript + Tailwind CSS 4 + `shadcn/ui` (Radix UI) + Lucide React + Motion + `@xyflow/react@13` + `elkjs` + CodeMirror 6 + Zustand 5 + TanStack Query/Table + React Hook Form + Zod + `@assistant-ui/react` + Streamdown。**禁止 Ant Design / Semi Design / FlowGram**。
- **后端**：Node.js 24+ + NestJS 11 (Express) + PostgreSQL + Drizzle ORM/Kit + DBOS Transact 5.8 + `@bpmn-io/feelin` + Ajv + Zod + CASL + `@a2a-js/sdk@1.3` + `@basilos-ai/workbench-sdk` + Pino + OpenTelemetry。**禁止 SQLite / MongoDB / Redis（非必要）/ Webpack 打包后端**。
- 版本以 lockfile 和当前安装包为准。不得仅凭最新版在线文档推断当前版本 API；必须核对已安装版本的类型声明、官方文档或实际测试。

## 4. 强制复用原则（先复用，后自研）

**默认规则：通用能力必须优先复用当前项目或成熟开源方案。未经复用审查，不得直接开始自研。**

每次新增或重写功能，必须按以下顺序检查：

1. **项目内部**：搜索现有组件、hooks、services、packages、设计模式和已解决的相同问题。
2. **已安装依赖**：确认现有框架是否原生提供该能力，检查当前锁定版本的官方 API、类型声明和示例。
3. **已登记资产**：检查 `docs/design-system/asset-registry.json` 和 `docs/design-system/capability-ownership.json`，优先复用已登记的上游组件、模板和模式。
4. **兼容的成熟开源方案**：只有前三项无法满足需求时，才评估新依赖；新增基础设施或重叠框架必须有 ADR 和维护成本评估。

必须区分：
- **复用**：实际调用上游组件/API，或采用可追溯的上游源码/模板。
- **适配**：为现有业务数据、权限、事件或交互增加薄适配层。
- **自研**：重新实现通用能力本身。仅仅安装依赖、沿用组件名称或复制外观，不算复用。

### 4.1 能力唯一归属

前端通用能力的权威实现见 [capability-ownership.json](docs/design-system/capability-ownership.json)。同一能力不得同时由两个独立框架或两套自研状态实现负责。

允许开发领域适配器和业务组件，但不得借“业务定制”之名重新实现通用输入框、消息容器、附件交互、表格、弹窗、滚动、图布局或缓存机制。

### 4.2 自研例外必须举证

只有以下情况允许自研：
- 需求属于本产品独有的业务领域能力，成熟方案不提供该业务语义；
- 已验证的成熟方案无法满足明确的功能、安全、可访问性或性能要求；
- 当前锁定版本存在可复现的兼容性限制，且升级或配置无法解决。

例外必须在 PR 中说明：检查过哪些现有实现/上游方案、具体不满足之处、证据、影响范围、为何不能通过适配解决，以及是否会淘汰旧实现。不得以“实现更快”“代码更少”“截图看起来相似”作为自研理由。

### 4.3 复用必须产生实际替换

引入成熟方案后，必须将其用于真实产品路径，并删除或收敛被替代的重复实现。禁止“安装但不用”“只包一层名字”“新旧组件并存且职责重叠”。

### 4.4 Upstream-first UI 工程规范与上游源码保护（强制）

凡属 `shadcn/ui`、`shadcn/ui AI Elements`、`assistant-ui`、`Streamdown`、`Motion` 等成熟开源体系已提供的组件或交互 Pattern，必须按源码级上游优先流程执行：

1. **获取官方完整源码与依赖**：直接从官方 registry/源码获取组件、Demo 组合、样式与状态处理，禁止仅凭文档摘要或截图重新实现。
2. **保护上游原始文件**：上游原始组件存放于 `apps/frontend/src/components/ui/upstream/`（含 `motion-primitives/` 子目录），并在 `docs/design-system/asset-registry.json` 的 `protectedUpstreamFiles` 中登记上游 URL、许可证、允许偏差与 SHA-256 校验和；`pnpm lint:governance` 递归校验哈希一致性，默认禁止修改上游 DOM 结构、样式、间距与动效。
3. **Storybook 原样复现**：接入真实业务数据前，必须在 Storybook 中使用官方示例数据原样复现官方 Demo 并核对视觉与交互一致性。
4. **轻量业务适配层（L4 Adapters）**：仅在 `adapters/`（如 `features/conversation/adapters/agent-trace-adapter.ts`）编写可单测的纯数据/事件映射，禁止在业务侧为上游 Trace/Subagent 额外套壳 Card、重复 Border/Shadow、手写折叠容器或装饰性动效。
5. **三层视觉对照验收**：涉及官方 Pattern 复用时，必须通过真实浏览器完成**官方 Demo / 本地 Storybook 原样复现 / 实际业务接入**三层视觉与交互对照，覆盖浅色/深色主题、键盘导航、Reduced Motion 与无横向溢出。全量迁移审计台账见 [frontend-consolidation-audit.md](docs/design-system/frontend-consolidation-audit.md)。
6. **官方组件能力驱动流程（Component Capability-Driven Design，强制）**：交互与动效建设遵循「**需求 → 官方组件能力调研 → 官方演示选型 → 组件组合 → 业务适配 → 视觉验收**」闭环；优先从 Motion Primitives 官方 33 组件与 92 个演示变体正向映射到产品场景，原样复用官方源码（零修改），禁止自行设计或仿制已有官方动效。全量能力审计与产品映射台账见 [motion-primitives-capability-audit.md](docs/design-system/motion-primitives-capability-audit.md)。

## 5. 模块边界与项目红线

1. `packages/*` 保持纯 ESM 同构，严禁 `node:*`、DOM 或框架依赖。
2. `apps/backend/src/runtime/` 保持通用 DSL 解释器，严禁硬编码客户批次号或测试 Agent ID。
3. `apps/agent-test-service` 与生产代码彻底隔离，严禁在 `apps/backend` 或 `apps/frontend` 中直接导入。
4. DBOS 严禁使用 bundler 打包；所有外部 I/O 封装在 `DBOS.runStep`/`DBOS.reserveStep`；副作用操作的幂等 key 跨同一逻辑操作重放稳定，参见执行可靠性契约。
5. 业务返工（`node_executions`）与技术重试（`node_attempts`）分表隔离；`SessionManagerService` 强制加锁隔离。
6. 前端运行态由后端 SSE（`execution_events` 单调 `seq`）驱动，严禁 `setTimeout` 伪造；历史回放零外部调用。
7. 严禁编造未在 `@basilos-ai/workbench-sdk` 证实的 Workbench 接口。
8. 同一业务数据只能有一个权威来源；React Flow 展示状态不得成为 DSL 的第二份可独立写入的事实来源。

## 6. 标准开发与验收流程

1. **确认产品闭环**：确认目标角色、权限、实体生命周期、删除/归档规则及完整用户旅程。
2. **完成复用审查**：记录内部实现、已安装依赖、上游方案、最终选择、自研例外和旧实现淘汰范围。
3. **定义数据归属**：明确服务端事实、客户端共享状态、局部 UI 状态及领域投影，禁止多个可写事实来源。
4. **按契约实现**：共享契约优先在 `packages/*` 完成并补充 Vitest；后端数据表变更同步 schema、bootstrap 与迁移。
5. **三重产品与工程验收**：
   - **功能与权限闭环**：后端 RBAC 403 负例、实体生命周期（含删除依赖 409 冲突）通过真实 PostgreSQL 集成测试。
   - **UX 与设计门禁**：`pnpm lint:design` 零豁免通过，覆盖 Loading/Empty/Error/403/Human-in-the-loop 等适用状态。
   - **浏览器与视觉验收**：Playwright 真实浏览器覆盖 6 视口响应式矩阵（`360x800`、`390x844`、`430x932`、`768x1024`、`1024x768`、`1440x900`，涵盖 Light / Dark 主题）、零横向溢出断言、移动端 Sheet/Drawer/全屏视图交互验证及关键页面截图核对（详见 [responsive-design-spec.md](docs/design-system/responsive-design-spec.md)）。
   - **四类产品质量审查（前端/产品变更强制）**：必须执行 Product / Design / UX / UI QA 四类审查，真实打开浏览器操作并读取实际截图验证（含展开/收起、长内容、空/错态及操作反馈克制性），不得仅凭源码推断、构建成功或 E2E 通过即判定产品体验合格。
   - **Frontend Design Governance**：遵循 `docs/design-system/chat-ux-contract.md` 的 Content First、Flat by Default、Progressive Disclosure 与 Pattern First；禁止为普通文本与工具调用记录默认套 Card 边框，连续运行时工具事件必须经展示层聚合（`ToolActivityGroup`）后渲染，禁止多层卡片嵌套。
6. **独立审查**：PR 必须提供复用审查证据、测试证据和已知限制。审查者应独立检查实际 diff；开发者/开发 Agent 的自我声明不能替代独立审查。

## 7. 强制质量门禁（严禁降低规则或跳过测试）

```bash
pnpm check:all         # build → typecheck → lint/arch/design/governance → test
pnpm test:integration  # 真实 PostgreSQL + DBOS + A2A 集成测试
pnpm test:e2e          # Playwright 真实浏览器验收（需 pnpm env:start 运行中）
```

- `lint:governance` 检查治理文件、能力归属表和 PR 复用审查模板的完整性；`PR reuse evidence` 检查 PR 正文是否提供复用审查和验收证据。
- 这些门禁检查的是规则和证据是否存在，不能单独证明每段业务代码都正确复用了上游能力；实际代码仍需独立 Review。
- 汇报测试结果时，必须严格区分**真实基础设施验证**、**A2A 测试服务验证**与**Workbench 待开放能力**。
- 不得为了让检查通过而删除、跳过、弱化门禁或扩大豁免。治理规则变更必须单独说明并接受审查。
