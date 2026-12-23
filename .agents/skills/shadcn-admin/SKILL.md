---
name: shadcn-admin
description: Integrate and extend the complete upstream shadcn-admin application for administration pages, navigation, resource management, forms, tables, and settings. Use for any Admin application task before writing custom UI or replacing existing upstream implementations.
---

# Shadcn Admin 应用集成规范

使用前先阅读 [架构文档](../../../docs/ARCHITECTURE.md)、[开发规范](../../../docs/DEVELOPMENT.md)、[前端规范](../../../apps/frontend/AGENTS.md) 与 [能力归属表](../../../docs/design-system/capability-ownership.json)。

## 能力归属与作用域防线

- **管理端宿主**：锁定版本 `satnaing/shadcn-admin`（`v2.2.1`，Commit `de00d9aecf83d50a2aba9770fdf25c4811b39281`）完整应用架构与页面模块。
- **基础控件**：遵循官方 [`shadcn`](../shadcn/SKILL.md) Skill 与锁定 CLI（`shadcn@4.24.1`）。
- **Chat / Playground 隔离**：正式对话端（`applications/chat/`）与 Playground（`features/sandbox/playground/`）独占归属 [`assistant-ui`](../assistant-ui/SKILL.md)（`ExternalStoreRuntime`）。**严禁**套用 `shadcn/rules/chat.md`（`MessageScroller` / `Message` / `Bubble`）覆盖或重写聊天端。
- **工作流与执行画布**：保留 React Flow（`@xyflow/react`）与 ELK（`elkjs`），不由 `shadcn-admin` 替代。

> **架构基线**：[ADR 0012](../../../docs/adr/0012-admin-full-app-host-migration.md) 已 **Accepted**（双宿主同源分区架构：Chat `/apps*` 冻结 React Router 7 + `assistant-ui`；管理端全部路径由 TanStack Router + `satnaing/shadcn-admin@de00d9a` 完整宿主承担）。通用表格能力唯一归属上游 `DataTable` 子系统（`applications/admin/upstream/components/data-table/*` + `upstream/hooks/use-table-url-state.ts` + `components/composite/DataTable.tsx` 薄壳），禁止新旧通用表格或 URL 状态管理并存。

## 核心原则

1. 优先运行并使用上游完整应用，而非参考截图、示例或目录结构自行重建。
2. 保留上游实际应用布局、路由、导航、表格、表单、主题和交互组合。
3. 真实后端通过 API Adapter、TanStack Query、Zod Schema 接入上游页面。
4. 删除演示数据、模拟用户（如 `@faker-js/faker` 生成数据）及不存在的业务动作。
5. 仅为本平台领域能力新增业务模块（13 个核心业务域保护清单见参考文档）。
6. 无上游扩展入口时，记录最小必要源码差异及维护责任。
7. 禁止创建第二套布局、导航、通用表格、权限系统及缓存机制。
8. 禁止修改 Chat Runtime 或引入第二套聊天架构。

## 开发顺序

1. 加载上游源码索引（[upstream.md](./references/upstream.md) 与 [source-map.md](./references/source-map.md)）及当前项目实际契约（[docs/CONTRACTS.md](../../../docs/CONTRACTS.md)）。
2. 定位上游最完整的可运行实现（`satnaing/shadcn-admin@de00d9aecf83d50a2aba9770fdf25c4811b39281`）。
3. 检查当前工程已有 Adapter 与 Feature（`apps/frontend/src/features/*`）。
4. 使用上游实现，接入真实业务数据（见 [integration.md](./references/integration.md) 与 [backend-adapter.md](./references/backend-adapter.md)）。
5. 验证鉴权、加载、失败、空状态、操作结果与系统内置资产只读边界。
6. 提供完整调用链证据：`上游源码 → 本地文件 → 生产调用入口`，以及真实浏览器多视口验收证据（见 [acceptance.md](./references/acceptance.md)）。
7. 删除已被替代的旧实现（遵循 `code-cleanup` Skill）。

> 目录结构相似、采用相同组件库、单测全绿，**不构成**完整应用复用的证明。未接入生产调用路径的 `upstream/` 文件禁止宣称复用完成。

## 参考文档

- [upstream.md](./references/upstream.md) — 上游精确版本、许可证、依赖对比与 CLI/MCP 获取入口
- [source-map.md](./references/source-map.md) — 上游完整应用文件到当前仓库模块的映射与差异
- [integration.md](./references/integration.md) — 应用基座集成、演示数据清理与领域业务保留边界
- [backend-adapter.md](./references/backend-adapter.md) — 真实 NestJS 后端接入、Query/RHF/Zod、权限与系统资产保护
- [acceptance.md](./references/acceptance.md) — 调用链证据、视觉对照、响应式与 Chat 回归验收清单
