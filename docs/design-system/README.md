# 六层产品与前端设计治理

本目录规定正式产品的目标契约，不代表所有组件已实现。产品范围以 [product-spec](../product/product-spec.md) 为准，技术版本以 lockfile 与 [技术规范](../standards/technology-standards.md) 为准。

| 层 | 权威文档 | 技术与责任 |
|---|---|---|
| L6 产品设计 | [product-design-contract.md](product-design-contract.md) | 用户角色、完整业务闭环、能力边界 |
| L5 交互设计 | [interaction-design.md](interaction-design.md) | 操作与反馈、可恢复状态、快捷键 |
| L4 页面模式 | [page-patterns.md](page-patterns.md) | React Router、App Shell、工作空间布局 |
| L3 复合组件 | [component-contracts.md](component-contracts.md) | 通用业务组件、React Flow、CodeMirror、TanStack |
| L2 基础组件 | [component-contracts.md](component-contracts.md) | shadcn/ui、Radix、Lucide、Sonner |
| L1 Token 与主题 | [ui-design-spec.md](ui-design-spec.md) | Tailwind v4、语义色、字号、间距 |
 
设计决策自 L6 向 L1；实施优先复用 L1–L3。安全与真实业务契约优先于任何视觉设计。发生冲突先修订权威文档和 ADR，不复制第二份规则。
 
[动效规范](motion-system.md) 与 [交互设计模式规范](interaction-patterns.md) 横切六层；[复杂领域专项](domain-patterns/README.md) 纵向细化六层，不新增层级。[验收矩阵](acceptance-matrix.md) 定义证据，而非完成度台账。Issue 记录目标及验收条件，PR 记录实现与证据。

参考 OA 的治理结构；不移植 OA 业务、FlowGram 或 SQLite 约束。当前基线前端仍为 PoC：缺少正式路由、完整 shadcn 基础组件及复合组件体系。现有 lint:design 仅覆盖有限静态模式，不能替代真实浏览器与设计审查。

## Pattern-first 设计资产治理
- [复用优先级规范](reuse-policy.md)：明确上游页面模式 → 官方 Blocks/UI → L3 复合组件 → 领域自研的四级优先级。
- [主题预设规范](theme-spec.md)：锁定 Tailwind CSS v4 `@theme inline` Neutral 预设、字体栈与业务语义 Token。
- [外部资产登记表](asset-registry.json)：登记全部迁移与规划中的上游源码来源、版本与许可证。
- [Motion Primitives 全量能力审计与产品映射](motion-primitives-capability-audit.md)：33 个官方组件 × 92 个演示变体正向映射到 11 个产品区域的权威台账（Component Capability-Driven）。
- [Motion Design Skill](../../.agents/skills/motion-design/SKILL.md)：沉淀 33 个交互设计模式卡片、场景选择指南与审查清单，配合官方 [Motion Animate Skill](../../.agents/skills/motion-animate/SKILL.md) 按需加载。

## 页面级 UX 契约
[Dashboard / 概览首页](page-specs/dashboard.md) 细化 L5–L6 的逐元素设计、数据和验收，不新增治理层。
[Chat Workspace 设计工程契约](chat-ux-contract.md) 定义 Chat 工作台的 4 类问题诊断法、Minimal Chrome、严格表面归属与 `lint:design` 静态防线。
[响应式设计与移动端交互规范](responsive-design-spec.md) 定义桌面/平板/移动端独立交互模式、官方 `Drawer (vaul)` 与 `Sheet` 复用规则、P0–P3 优先级范围及 6 视口 Playwright 自动化验收门禁。
