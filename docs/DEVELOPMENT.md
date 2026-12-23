# 开发与整体开源复用规范

全仓通用开发流程的唯一权威，适用于新功能、重构、缺陷修复和 AI 生成代码。[ARCHITECTURE](ARCHITECTURE.md) 记录当前技术基线，[QUALITY](QUALITY.md) 记录实际验收。目标是增加业务能力而非自研通用代码或文档数量。

## 开发前复用审查

先定义用户目标、业务闭环与现有实现。对每个独立能力，从最高可行层级向下评估：

| 层级 | 优先复用对象 |
|---|---|
| L5 系统/应用 | 可合法复用的成熟开源应用、完整架构、官方应用模板 |
| L4 子系统 | 完整 Chat、编辑器、编排/执行、文件阅读等子系统 |
| L3 模块/页面 | 官方 Blocks、组合模式、完整示例 |
| L2 组件 | 上游 registry、UI/交互控件 |
| L1 API/SDK | 框架原生 API、hooks、工具函数 |

先搜索内部现有能力与团队授权资产，再检查现有依赖及官方完整源码/示例；不能满足才考虑新方案，核对锁定版本、许可证、维护、兼容、安全、性能、升级及退出成本。不得为了高层复用引入重复后端、状态源或不兼容的框架；优先可独立移植的子系统。自研不是默认选项。新增核心框架/重叠依赖先做 ADR，更新 lockfile。

- 复用：真实运行路径调用官方实现或可追溯源码、模板。
- 适配：领域 DTO、权限、事件、数据及业务扩展插槽；不复制上游内部状态或样式。
- 自研：成熟方案不提供的产品业务语义或有证据无法满足的通用能力。
- 前端能力 owner 以 [capability-ownership.json](design-system/capability-ownership.json) 为准，已登记资产见 [asset-registry.json](design-system/asset-registry.json)。不能用现有自研实现阻碍更高层可行复用。

## 自研例外

必须说明尝试过的完整方案、锁定源码/API、可复现限制、安全/可靠性/性能证据、配置/升级/薄 adapter 为何不可行、维护责任及退出条件。仅“实现更快”“截图相似”“代码更少”不是理由。产品特有业务模块仍消费共享契约和成熟通用能力。禁止无意义 wrapper 或第二个可写数据源。

## 复用后的淘汰要求

引入必须落入生产/真实用户调用路径；被替换的通用组件或旧基础设施删除或收敛为 adapter；迁移期间的双轨需明确单一 owner、兼容边界、测试与退出 Issue。禁止仅安装依赖、重命名或新旧重复实现。旧数据和权限、异常、人审/产物等业务功能必须等价迁移。未完成验收不要声称完成。

## 上游样式与主题集成要求

- 获取官方完整 registry、依赖、组合 demo 和样式，保留来源、版本、许可证。原样 UI 文件位于 apps/frontend/src/components/ui/upstream/（含 assistant-ui、Motion Primitives、AI Elements），在 asset-registry.json 的 protectedUpstreamFiles 登记 URL、许可、SHA-256 及已有允许偏差；禁止手改原始 DOM、样式和动效。升级必须可追溯，并经独立审查，不直接重算哈希掩盖篡改。
- 官方优先 UI 工作流（Official-first）：所有 UI 任务先加载 `.agents/skills/shadcn/SKILL.md` 并执行 `pnpm ui:info`，按 Application → Block → Pattern → Component 检索，经 `ui:search/view/docs/diff` 核验后用固定 `shadcn@4.24.1` CLI 安装；禁止手写或改写 `components/ui/*`。业务组合与 Adapter 放 `features/` 或 `components/composite/`；Registry 白名单与依赖治理见 [registry-policy.json](design-system/registry-policy.json)，组件来源与完整性见 [ui-component-manifest.json](design-system/ui-component-manifest.json)，门禁 `pnpm lint:ui`。完整步骤与禁止行为见 [DESIGN](DESIGN.md)。
- 用官方 props、组件插槽、主题 token 和领域 adapter 进行适配；禁止为 Trace/Subagent 额外套卡片、重复边框、手写替代折叠或布局动效。
- Tailwind 4 使用官方 @source 扫描依赖产物（如 Streamdown），登记 tailwindIntegration；lint:design 检查来源、目录和存在的构建产物工具类；禁高特异后代选择器覆盖上游 Markdown 内部结构。
- UI 上游复用先在 Storybook 原样运行官方示例，再接入真实数据，核对官方 demo / 本地 Storybook / 实际业务三层行为和视觉。

## Native 能力资产治理

业务页面只读取真实后端接口与持久化数据，空数据展示规范 Empty State；禁止硬编码示例列表、Mock 回退或默认填充业务内容。Native 资产严格区分 System Assets（`assets/native/`，`assetKind=system`，通过 `pnpm bootstrap:native` 显式幂等安装/发布）、User Assets（管理端/API 创建，`assetKind=user`）与 Test Fixtures（`tests/fixtures/`，仅测试与 Storybook 使用，生产源码不得引用）。生产后端禁止 `builtin-mock` Connector、模拟工具结果、自动种子与演示入口；Connector 必须由真实 MCP Server 提供工具发现与授权执行，Agent 必须显式声明模型、Skills、Connector 与工具权限。主 Agent、工作流节点与 Playground 统一经 `NativeAgentRuntimeService` 加载同一份 Agent 配置并共享执行器，入口只传运行上下文（对话模型优先）；禁止在入口层复制能力装配逻辑。真实端到端验收使用 `pnpm verify:native`（真实模型 + 真实工具 + 真实输入/网页 + 真实产物）。完整分类、清单与门禁见 [DATA_GOVERNANCE](DATA_GOVERNANCE.md)。

## 标准开发流程与验收标准

前端专项流程必须执行 [FRONTEND_WORKFLOW](FRONTEND_WORKFLOW.md)；后端按 [backend AGENTS](../apps/backend/AGENTS.md)、[CONTRACTS](CONTRACTS.md) 与 [QUALITY](QUALITY.md) 执行。跨端任务先确定共享契约，再分别按对应阶段实施，使用同一 Issue/PR 证据，不新建重复流程。

Issue 定义产品/失败/权限边界 → 复用审查（层级、路径、owner、上游版本、选择）→ 契约/适配/淘汰设计 → 实现 → 测试与真实用户路径 → PR 独立审查。
- TypeScript strict/noUncheckedIndexedAccess，禁止 any；共享 Schema 与验证器同源；新增数据结构同步 Drizzle migration 和隔离开发 bootstrap。不得机械多层封装。
- Git 使用 main + feat/<issue>-slug、fix/<issue>-slug、docs/slug、refactor/slug、chore/slug；Conventional Commits；非琐碎 Issue-first、PR 必填复用、自研例外和验收。验证失败/未运行如实记录。
- UI 需真实浏览器、状态覆盖和目视审查；服务端需核对权限、版本、事务、幂等、并发/恢复及错误语义。门禁与独立审查详见 [QUALITY](QUALITY.md)。
- 文档维护：改现有权威章节/索引，删除被取代的规则；证据留在 PR/CI。使用 [upstream-reuse](../.agents/skills/upstream-reuse/SKILL.md) 与 [documentation-maintenance](../.agents/skills/documentation-maintenance/SKILL.md) 执行专项任务，而不是重复写规则。
