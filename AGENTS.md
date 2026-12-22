# AGENTS.md — Multi-Agent Studio

本文件是全仓入口，不是完整开发手册。先确认本次任务，再读取相关文档与目标目录的 AGENTS.md；不要一次加载全部 docs、ADR 或 Skills。

## 产品与工程边界

企业多 Agent 协作应用平台：主 Agent 统一对话入口，确定性 Workflow 按需异步执行；管理端配置与运维，用户端使用已发布应用。生产接入 Workbench，Sandbox 独立测试，不能将测试结果冒充生产验收。

## 按任务读取

| 任务 | 权威入口 |
|---|---|
| 产品、角色、生命周期 | [PRODUCT](docs/PRODUCT.md) |
| 架构、技术选型、工程目录 | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| 新功能、重构、开源选型 | [DEVELOPMENT](docs/DEVELOPMENT.md) |
| 前端、动效、移动端 | [DESIGN](docs/DESIGN.md) + [frontend AGENTS](apps/frontend/AGENTS.md) |
| 后端、DSL、消息与执行 | [CONTRACTS](docs/CONTRACTS.md) + [backend AGENTS](apps/backend/AGENTS.md) / [packages AGENTS](packages/AGENTS.md) |
| 安全、测试、审查 | [QUALITY](docs/QUALITY.md) |
| 环境、部署 | [OPERATIONS](docs/OPERATIONS.md) |
| 文档导航、如何维护 | [docs index](docs/README.md) |

测试服务另读 [agent-test-service AGENTS](apps/agent-test-service/AGENTS.md)。局部规则不能放宽全仓红线。

## 开发原则（强制）

- Architecture-first / Application-first：先定位系统和能力 owner，按完整应用 → 子系统 → 页面/模块 → 组件 → SDK/API 评估最高可行复用层级；不以安装组件数衡量复用质量。
- Upstream-first：现有实现、已锁版本官方源码/完整示例与成熟开源优先；核对兼容、许可、安全和维护成本；领域 adapter 薄且可测。
- Single Source of Truth：同一事实只有一个 owner；不得重复 Chat runtime、缓存、DSL、状态机或通用引擎。替换需要真实消费路径及旧实现清理，临时并存有退出条件。
- 保护上游原始源码及 [资产登记](docs/design-system/asset-registry.json)、[能力归属](docs/design-system/capability-ownership.json)；不可用修改原文件或哈希掩盖偏差。
- 不虚构 SDK/接口、运行状态、测试或生产能力。业务与安全优先于视觉和短期交付。

## 全仓红线

- packages/* 纯同构 ESM；禁止 apps 相互直接 import、Node/DOM/框架耦合共享包；通用引擎和页面不得硬编码客户或测试 ID。
- DBOS 确定性执行、tsc 不 bundle；外部 I/O 与副作用封装持久化 step，逻辑 operation key 跨技术重试稳定；Session 隔离与锁、业务返工/技术重试独立。
- 后端是业务事实源；SSE 真实事件、严格 seq 去重/补偿；回放零外部执行。权限、租户和对象归属由服务端强制校验，未验证授权 fail closed。
- 不提交凭证、客户数据、运行产物；不跳过失败测试或减弱门禁。规范冲突须显式修订权威文档，不静默绕过。

## 交付方式

1. 非琐碎任务关联 Issue，确认用户目标、失败/权限边界、复用候选和验收。
2. 定义能力归属、契约、适配与淘汰范围；重大技术决策写 ADR。
3. 实现、补充适用正反例；修改真实规则时同步权威文档。文档无新增事实时不重复写。
4. 执行实际门禁：`pnpm check:all`、`pnpm test:integration`、`pnpm test:e2e`（按范围与环境；CI 配置不变）。UI 需真实浏览器、截图目视、键盘及响应式验收。
5. PR 记录证据/未验证限制；独立审查实际 diff，不把自检视作独立批准。禁止 force push main。

## Code Review Rules

优先拦截重复通用能力、第二可写事实源、破坏共享契约或授权、未受保护副作用、虚假运行状态及门禁弱化。格式与静态规则交给自动化。参见 [QUALITY](docs/QUALITY.md)。
