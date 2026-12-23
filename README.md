# Multi-Agent Studio

**通用多智能体协作与应用构建平台**（General-purpose Multi-Agent Collaboration & Application Platform）。

Multi-Agent Studio 是一个独立、可扩展的 AI Native 多智能体协作平台，面向复杂业务场景提供 Agent 资源集成、确定性工作流、自主智能体协作、应用构建与运行治理能力。

平台采用 Provider 无关的架构设计，支持通过内置 Native Runtime 独立运行，也支持通过 Adapter 接入 Workbench 等外部智能体平台，复用企业已有的 Agent 资源。Workbench 是平台支持的一种外部 Agent Provider，而不是整个系统的基础依赖。

通过 Studio 管理端完成资源配置、流程编排、应用构建与调试，通过 Chat 用户端提供统一的自然语言交互、实时协作过程展示及任务成果交付。

平台致力于在确定性业务约束与 Agent 自主执行能力之间建立平衡，使多智能体协作具备可配置、可观测、可追溯、可治理和可扩展的工程能力。

## 产品架构

| 层级 | 职责 |
|---|---|
| 产品层（Application） | **Studio** 构建、配置、调试、治理；**Chat** 使用、协作、任务交付 |
| 核心编排层（Orchestration） | 确定性编排 Workflow Engine + 自主协作 Agent-as-Tool，统一 Agent 执行契约（Invocation / Session / Event / Artifact / Capability） |
| 运行与集成层（Provider） | **Native**（Agents SDK 内置运行环境）、**Workbench**（Adapter 外部运行环境）及未来其他平台 Adapter |
| 共享基础设施（Infrastructure） | 模型管理、Skills、Connectors、ArtifactStore、持久化执行、Session 管理、事件流、权限治理、运行监控 |

两种平等的独立部署形态：

- **独立运行模式（Standalone）**：Native Runtime 提供模型、Skills、Tools 与完整 Agent 构建、编排、运行与交付能力，不依赖 Workbench。
- **平台集成模式（Integrated）**：通过 Provider Adapter 复用 Workbench 等企业已有 Agent 资源，提供协作编排、应用构建及运行治理。

平台核心领域是 **Agent Integration / Agent Orchestration / Execution Governance / Application Delivery**；模型、Skills、Connectors、Sandbox 均为支撑这些核心领域的基础能力。架构原则：Provider-agnostic、Runtime-independent、Resource-centric、Hybrid Orchestration、Capability-driven、Application-oriented、Reuse-first。

## 开发启动

Node >=24、pnpm 11.1.2、PostgreSQL。配置本地 .env（参考 .env.example）。

```bash
pnpm install
pnpm env:init
pnpm env:start
pnpm env:health
pnpm check:all
```

系统内置真实能力（模型供应商与模型、Skills、真实 MCP Connector、Agents、Workflows、Applications）定义在 `assets/native/`，不随服务启动自动写入，需显式执行 `pnpm bootstrap:native` 幂等安装/发布；无真实数据时页面展示 Empty State。可通过 `pnpm verify:native` 使用真实模型与真实工具完成端到端验收。资产分类与治理规则见 [DATA_GOVERNANCE](docs/DATA_GOVERNANCE.md)。

[工程知识地图](docs/README.md) · [产品](docs/PRODUCT.md) · [架构](docs/ARCHITECTURE.md) · [开发/部署](docs/OPERATIONS.md) · [Agent 开发入口](AGENTS.md)

开发遵循 Application-first / Upstream-first：优先复用完整成熟系统或子系统，领域适配、真实验收及淘汰重复实现。
