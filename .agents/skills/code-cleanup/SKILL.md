---
name: code-cleanup
description: Safely remove superseded implementations, giant legacy components, duplicate renderers, dead CSS, and unused dependencies after replacement features pass acceptance.
---
# 旧实现清理（Removal-first）

清理前先确认新实现已通过 `pnpm check:all` 与对应 `pnpm test:e2e`。

## 清理清单

1. **确认零消费路径**：使用全局检索确认旧组件、旧 Hook、旧 Context 回调已无任何生产引用。
2. **整块移除被替代资产**：删除巨型编排组件、重复的消息渲染/操作栏/输入框实现，不保留“以防万一”的僵尸文件或注释代码。
3. **清理附属债务**：移除为旧组件或覆盖上游样式而写的冗余 CSS、废弃状态字段与未使用的 npm 依赖。
4. **同步文档与归属表**：若删除了曾登记的组件或变更了模块边界，同步更新 [架构文档](../../../docs/ARCHITECTURE.md) 与 [能力归属表](../../../docs/design-system/capability-ownership.json)。
5. **全量复验**：清理完成后再次运行 `pnpm check:all && pnpm test:integration && pnpm test:e2e`。
