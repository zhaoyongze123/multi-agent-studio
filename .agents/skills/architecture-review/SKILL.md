---
name: architecture-review
description: Audit frontend and full-stack architecture to detect split runtimes, god components, duplicate writable sources of truth, capability overlap, and broken dependency directions.
---
# 架构审查（Architecture Review）

审查前先读 [架构文档](../../../docs/ARCHITECTURE.md) 与 [能力归属表](../../../docs/design-system/capability-ownership.json)。

## 高优先级检查项

1. **双 Runtime / 多事实源**：是否存在两个独立的 `useExternalStoreRuntime`、两套 SSE 客户端，或把 TanStack Query 服务端数据复制到可写 Zustand/本地 state。
2. **巨型编排组件**：是否存在同时承担 Runtime 初始化、数据请求、SSE 订阅、拖拽布局和业务渲染的超大组件（如 > 400 行且跨多层职责）。
3. **依赖方向倒置**：应当是“开源应用基座通过 Adapter/插槽加载业务”，而非“自研页面包裹并劫持开源组件（如用 `Text` 插槽替换整条 `AssistantMessage`）”。
4. **边界越界**：`apps/*` 之间禁止直接 import；`packages/*` 保持纯同构 ESM；基础 UI 层禁止反向导入 `features/*`。
5. **输出要求**：每条发现必须附带精确文件路径、行号、违反的 owner/原则，以及可执行的收敛建议。
