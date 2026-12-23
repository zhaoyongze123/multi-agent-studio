# AGENTS.md — Multi-Agent Studio

本文件是全仓入口。先确认任务，再按需加载对应 Skill 与文档；不要一次加载全部 docs 或 Skills。

## 四层工程治理体系

- **L1 · AGENTS.md（本文件与各子工程 AGENTS.md）**：全局规则、架构边界与交付红线。
- **L2 · Skills（`.agents/skills/`）**：按任务加载专项实施指南（官方框架 + 通用工程流程）。
- **L3 · References（`docs/`）**：权威事实来源（产品、架构、契约、设计、质量、运维、ADR）。
- **L4 · Engineering Gates（`scripts/` & CI）**：自动化门禁（边界、资产哈希、单测、集成、E2E、PR 证据）。

## 按任务加载（Docs + Skills）

修改代码前必须主动读取 [DEVELOPMENT](docs/DEVELOPMENT.md) 的标准流程，再读取下表对应文档和 Skill；链接不是自动加载的保证。涉及前端（含跨端任务）必须先执行 [前端 SOP](docs/FRONTEND_WORKFLOW.md)，UI 任务必须加载仓库锁定的官方 [shadcn Skill](.agents/skills/shadcn/SKILL.md)，不得以自写 Skill 或手写组件替代。

| 任务 | 权威文档（L3） | 按需加载 Skill（L2） |
|---|---|---|
| 产品、角色、生命周期 | [PRODUCT](docs/PRODUCT.md) | `product-acceptance` |
| 架构、选型、架构审查 | [ARCHITECTURE](docs/ARCHITECTURE.md) | `application-first` / `architecture-review` |
| 新功能、重构、开源集成 | [DEVELOPMENT](docs/DEVELOPMENT.md) | `upstream-reuse` / `upstream-integration` |
| 前端、Chat、Adapter、动效 | [前端 SOP](docs/FRONTEND_WORKFLOW.md) + [DESIGN](docs/DESIGN.md) + [frontend AGENTS](apps/frontend/AGENTS.md) | `assistant-ui*` / `shadcn` / `adapter-design` / `motion-design` |
| 管理端应用、表格、表单、设置 | [前端 SOP](docs/FRONTEND_WORKFLOW.md) + [DESIGN](docs/DESIGN.md) + [frontend AGENTS](apps/frontend/AGENTS.md) | `shadcn-admin` / `shadcn` / `adapter-design` |
| 后端、DSL、消息与执行 | [CONTRACTS](docs/CONTRACTS.md) + [backend AGENTS](apps/backend/AGENTS.md) / [packages AGENTS](packages/AGENTS.md) | `adapter-design` |
| 验收、清理、文档维护 | [QUALITY](docs/QUALITY.md) + [DATA_GOVERNANCE](docs/DATA_GOVERNANCE.md) + [docs index](docs/README.md) | `product-acceptance` / `code-cleanup` / `documentation-maintenance` |
| 环境、部署 | [OPERATIONS](docs/OPERATIONS.md) | — |

测试服务另读 [agent-test-service AGENTS](apps/agent-test-service/AGENTS.md)。局部规则不能放宽全仓红线。

## Skill 作用域边界（强制）

- **Chat / Playground 对话运行时**：独占归属 `assistant-ui*`；**禁止**在 Chat/Playground 中套用 `shadcn` 的 `rules/chat.md`（`MessageScroller` / `Message` / `Bubble`）。
- **管理端应用与基础控件**：管理端完整应用集成归 `shadcn-admin`；通用 `Dialog` / `Button` / `Sheet` / 基础控件与 CLI/Registry 归 `shadcn`。
- **Workflow 画布与业务适配**：画布归 React Flow / ELK；业务状态与后端协议归项目 Adapter 与 Contracts。
- **资产隔离**：[`.agents/skills-lock.json`](.agents/skills-lock.json) 仅治理开发 Agent 工程 Skills，严禁与运行时业务 Skills（`assets/native/skills/`）混淆。

## Official-first UI 开发工作流（强制）

所有 UI 任务必须加载官方 [shadcn Skill](.agents/skills/shadcn/SKILL.md)，并依次执行：需求/交互分析 → 加载 Skill → `pnpm ui:info` 获取项目上下文 → 检查已有实现 → 按 Application → Block → Pattern → Component 检索上游 → `ui:search` / `ui:view` / `ui:docs` 核验真实源码、API 与依赖 → `ui:diff` / dry-run 后安装 → 通过 Adapter、Hook、Props、Composition 接入真实业务 → 真实浏览器视觉与交互验收 → 工程门禁通过后提交 PR。

- 官方工具链：CLI 固定 `shadcn@4.24.1`（`apps/frontend/package.json`），组件只经官方 CLI / Registry 引入；统一 `components.json`、Registry 白名单与组件来源清单。
- 禁止手写/改写成熟上游通用 UI、截图复刻、重复封装、擅改受保护上游源码、把通用 UI 挪入业务目录、使用虚假数据验收。
- 业务扩展仅限页面组合、领域组件、Adapter、Hook、数据映射、权限与平台交互；无成熟上游实现时须提交检索证据、差异分析与最小扩展方案，经审批后登记 `registry-policy.json` 与 `ui-component-manifest.json`。
- 工程门禁：`pnpm lint:ui`（工具链/白名单/完整性/重复检测）、`pnpm lint:governance`、`pnpm test:visual` 与 CI；完整流程见 [DESIGN](docs/DESIGN.md)，存量审计与例外见 [UI 审计](docs/design-system/ui-audit.md) 与 [资产登记](docs/design-system/asset-registry.json)。

## 开发原则（强制）

- **Application-first & Framework-first**：优先复用成熟完整应用架构与官方 Runtime，不以零散组件拼装替代应用基座。
- **Upstream-first & Extension-first**：优先使用已锁版本官方源码与示例，通过官方扩展机制挂载业务，不侵入上游源码。
- **Single Ownership & Adapter-first**：每项通用能力唯一归属；业务系统与开源框架间只写薄而可测的 Adapter。
- **Evidence-first & Removal-first**：交付须有可运行基准与实测证据；新实现验收后必须删除被替代的重复旧代码。
- 保护 [资产登记](docs/design-system/asset-registry.json) 与 [能力归属](docs/design-system/capability-ownership.json)；不虚构 SDK/接口、状态或测试结果。

## 全仓红线

- `packages/*` 纯同构 ESM；禁止 `apps` 相互直接 import；通用引擎和页面不得硬编码客户或测试 ID。
- DBOS 确定性执行、tsc 不 bundle；外部 I/O 封装持久化 step，逻辑 operation key 跨技术重试稳定。
- 后端是业务事实源；SSE 真实事件、严格 `seq` 去重/补偿；未验证授权 fail closed；后端缺口功能不前端伪造。
- 真实数据驱动：业务页面只基于真实接口与持久化数据渲染，空数据展示 Empty State；禁止硬编码演示/Mock 填充界面。
- 资产严格区分 System Assets（`assets/native/`，`assetKind=system`，通过 `pnpm bootstrap:native` 显式安装/发布）、User Assets（用户创建）与 Test Fixtures（`tests/fixtures/`，仅测试/Storybook）；生产禁止 `builtin-mock` Connector、模拟结果、自动种子、Sandbox 与本地开发身份；测试资产不得混入生产业务逻辑。
- 不提交凭证、客户数据或运行产物；不跳过或删除失败测试以弱化门禁。

## 交付与审查

1. 明确能力归属、契约、Adapter 边界与旧实现淘汰范围；重大决策写 ADR。
2. 增量实现并配齐单测/集成/E2E；事实变更时同步权威文档。
3. 执行门禁：`pnpm check:all`、`pnpm test:integration`、`pnpm test:e2e`（UI 需多视口与真实浏览器验收）。
4. Review 优先拦截双 Runtime、重复通用能力、第二可写事实源、越权与门禁弱化（见 [QUALITY](docs/QUALITY.md)）。
