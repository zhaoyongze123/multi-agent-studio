# 工程知识地图

本目录是仓库内当前工程知识入口。根 [AGENTS.md](../AGENTS.md) 负责指令路由；README 面向使用者；代码、manifest/lockfile、共享 Schema 和测试负责可执行事实；文档解释不可由代码直接回答的产品/架构/治理规则。阅读时只选任务相关项。

| 文档 | 唯一职责 | 何时更新 |
|---|---|---|
| [PRODUCT](PRODUCT.md) | 产品范围、用户任务、权限、资源生命周期 | 产品/角色/状态流变更 |
| [ARCHITECTURE](ARCHITECTURE.md) | 目录、技术栈、系统及能力边界、当前实现入口 | 架构/依赖/模块变化 |
| [DEVELOPMENT](DEVELOPMENT.md) | 全仓整体开源复用、开发与协作方式 | 开发流程、复用策略变化 |
| [FRONTEND_WORKFLOW](FRONTEND_WORKFLOW.md) | 前端强制实施 SOP：官方 Skill、CLI/Registry、业务组装和交付证据 | 前端工具链或阶段门禁变化 |
| [DESIGN](DESIGN.md) | 产品交互、视觉、响应式、动效 | UI 契约变化 |
| [CONTRACTS](CONTRACTS.md) | 领域契约索引；复杂规则按需下钻 | 共享契约或外部平台边界变化 |
| [QUALITY](QUALITY.md) | 安全、测试、验收及门禁 | 风险、门禁、验收流程变化 |
| [DATA_GOVERNANCE](DATA_GOVERNANCE.md) | Native Capability & Application Bootstrap：System Assets / User Assets / Test Fixtures 分类、真实执行边界与显式安装 | 系统资产、Connector、Skills、测试 Fixture 或清理策略变化 |
| [OPERATIONS](OPERATIONS.md) | 本地启动、部署、故障处理 | 命令/运行环境变化 |
| [资产登记](design-system/asset-registry.json) / [能力归属](design-system/capability-ownership.json) | 机器可读的上游来源、哈希与唯一 owner | 资产/能力归属变化 |
| [Official-first UI 治理](design-system/ui-audit.md) | 官方 shadcn 工具链、Registry 白名单、组件来源清单与存量审计整改记录 | 上游组件、CLI 版本、例外或审计状态变化 |
| [OpenAI Agents SDK 治理](upstream/openai-agents-sdk/SOURCE.md) | 锁定 SDK 版本、原生能力清单、L1/L2/L3 映射与 PoC 实测证据 | SDK 版本或 Runtime 能力变化 |
| [assistant-ui 上游治理](upstream/assistant-ui/SOURCE.md) | 锁定 assistant-ui npm / registry 快照、Radix 变体、源码对齐与官方 Thread 扩展插槽基准 | assistant-ui 版本、registry 快照或 Thread 插槽变化 |
| [shadcn-admin 迁移准备](upstream/shadcn-admin/MIGRATION-READINESS.md) | 锁定 satnaing/shadcn-admin@v2.2.1 基线、依赖兼容性分析、13 个业务域清单与 PR 1–PR 8 路线 | 管理端基座迁移状态或依赖基线变化 |
| [shadcn-admin 上游治理](upstream/shadcn-admin/SOURCE.md) | 锁定 satnaing/shadcn-admin@de00d9a 基准构建实测与核心上游模块接入边界 | 上游版本或管理端宿主模块变化 |
| [纯净上游参考基准](upstream/REFERENCES.md) | 锁定 shadcn-admin、assistant-ui default template 与 with-external-store 三大基准与裁剪原则 | 上游基准或双宿主边界变化 |

[ADR](adr/) 是历史决策，不是当前操作指南。按变更主题查阅：0001 技术基线、0002 复用、0003 分层治理、0004 双端、0005 assistant-ui、0006 隔离 Agent SDK、0007 主 Agent、0008 聊天应用模板、[0009 Agent-first 工程知识](adr/0009-agent-first-engineering-knowledge.md)、[0010 管理端应用架构](adr/0010-admin-application-architecture.md)、[0011 Native 资产与 Provider 边界](adr/0011-native-asset-and-provider-boundary.md)、[0012 管理端完整应用基座迁移 (Proposed)](adr/0012-admin-full-app-host-migration.md)、[0013 统一资源信息架构与模型注册表](adr/0013-unified-resource-ia-and-model-registry.md)。旧 ADR 中的计划/版本为当时记录，当前事实以实现及本目录为准。

## 通用模板如何维护

- 每份文档只回答一个稳定问题，开头说明职责；事实附真实源码/命令/测试入口，要求和已验证状态分开。不要重复 lockfile、接口类型、测试结果和代码说明。
- 先定位权威文档再改最小章节。历史调研、阶段计划、截图和 CI 记录留在 Issue/PR 与 Git 历史，不为每个任务生成长期 Markdown。
- 新文档必须有明确阅读触发、唯一职责及维护条件，并从此索引或契约索引可达；无消费者或被取代就删除。安全、领域契约、历史决策不随意删除。重大决策用 ADR（背景、选项、决定、后果、状态）。
- 新项目可复用本目录布局、AGENTS、Skills、门禁与 PR 流程；项目专属产品/契约/技术栈须重新填写，不照搬本项目事实，不机械增加层次。
- 依据：[AGENTS.md 开放格式](https://agents.md/)、[Codex 指令层级](https://developers.openai.com/codex/guides/agents-md)、[OpenAI Harness Engineering](https://openai.com/index/harness-engineering/)、[Agent Skills 规范](https://agentskills.io/specification)、[Diátaxis](https://diataxis.fr/)。借鉴分层上下文、渐进式加载、面向任务的知识分类；不要求引入新的文档平台或依赖。
