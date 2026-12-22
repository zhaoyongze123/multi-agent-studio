# AGENTS.md — Multi-Agent Studio

本文件是全仓入口。先确认任务，再按需加载对应 Skill 与文档；不要一次加载全部 docs 或 Skills。

## 四层工程治理体系

- **L1 · AGENTS.md（本文件与各子工程 AGENTS.md）**：全局规则、架构边界与交付红线。
- **L2 · Skills（`.agents/skills/`）**：按任务加载专项实施指南（官方框架 + 通用工程流程）。
- **L3 · References（`docs/`）**：权威事实来源（产品、架构、契约、设计、质量、运维、ADR）。
- **L4 · Engineering Gates（`scripts/` & CI）**：自动化门禁（边界、资产哈希、单测、集成、E2E、PR 证据）。

## 按任务加载（Docs + Skills）

| 任务 | 权威文档（L3） | 按需加载 Skill（L2） |
|---|---|---|
| 产品、角色、生命周期 | [PRODUCT](docs/PRODUCT.md) | `product-acceptance` |
| 架构、选型、架构审查 | [ARCHITECTURE](docs/ARCHITECTURE.md) | `application-first` / `architecture-review` |
| 新功能、重构、开源集成 | [DEVELOPMENT](docs/DEVELOPMENT.md) | `upstream-reuse` / `upstream-integration` |
| 前端、Chat、Adapter、动效 | [DESIGN](docs/DESIGN.md) + [frontend AGENTS](apps/frontend/AGENTS.md) | `assistant-ui*` / `adapter-design` / `motion-design` |
| 后端、DSL、消息与执行 | [CONTRACTS](docs/CONTRACTS.md) + [backend AGENTS](apps/backend/AGENTS.md) / [packages AGENTS](packages/AGENTS.md) | `adapter-design` |
| 验收、清理、文档维护 | [QUALITY](docs/QUALITY.md) + [DATA_GOVERNANCE](docs/DATA_GOVERNANCE.md) + [docs index](docs/README.md) | `product-acceptance` / `code-cleanup` / `documentation-maintenance` |
| 环境、部署 | [OPERATIONS](docs/OPERATIONS.md) | — |

测试服务另读 [agent-test-service AGENTS](apps/agent-test-service/AGENTS.md)。局部规则不能放宽全仓红线。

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
