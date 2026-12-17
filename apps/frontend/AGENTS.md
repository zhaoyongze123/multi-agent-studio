# Frontend 局部规则
继承 [根规则](../../AGENTS.md)，不可放宽。修改前必读 [六层设计系统](../../docs/design-system/README.md)、[Pattern-first 复用规范](../../docs/design-system/reuse-policy.md)、[主题规范](../../docs/design-system/theme-spec.md)、[页面模式](../../docs/design-system/page-patterns.md)、[组件契约](../../docs/design-system/component-contracts.md) 与对应 [领域专项](../../docs/design-system/domain-patterns/README.md)。
- React 19/Vite/Tailwind v4/shadcn（`components.json` 管理）、React Flow/ELK、CodeMirror、TanStack Query/Table、Zustand、RHF/Zod 是基线；先查现有组件和上游成熟资产（`asset-registry.json`），禁止看截图重画通用组件。
- App Shell 不包含客户流程 ID、固定业务表单或完整 runtime 订阅；输入/结果由 DSL 驱动。四模式共享画布；Live/Replay 使用实际版本。
- UI 改动提供真实浏览器 E2E、截图目视检查、错误/空/加载态及键盘可操作性；不新增 PoC 豁免。

- 修改已有页面前阅读对应页面级设计契约：[Dashboard](../../docs/design-system/page-specs/dashboard.md)。逐元素核对功能、字段、按钮、状态、数据和验收，不以截图或组件数量代替产品闭环。
