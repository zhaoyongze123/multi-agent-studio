# 0011 Native 资产与 Provider 边界

- 状态：已采纳（入口拆分决定已由 [ADR 0013](0013-unified-resource-ia-and-model-registry.md) 取代；系统资产只读与系统设置产品化约束继续有效）
- 日期：2026-12-23
- 相关：[管理端应用架构](0010-admin-application-architecture.md)、[架构](../ARCHITECTURE.md)、[数据治理](../DATA_GOVERNANCE.md)

## 背景

管理端同时存在 Agent 目录（`/agents`）与 Agent Sandbox（`/sandbox/agents`）、模型管理（`/models`）与 Sandbox 模型配置（`/sandbox/models`）。需要判断是否可以合并入口，以及 Native System Assets 与 Workbench Provider 的边界。

核查当前后端契约后的结论：

- Native 系统资产通过 `/api/sandbox/models`、`/api/sandbox/skills`、`/api/sandbox/connectors` 与 `/api/agents/native` 以 `assetKind: "system"` 安装，与用户资产共用同一套 Sandbox 管理 API；后端对系统内置模型、Skill、Agent 强制拒绝删除。
- `GET /api/agents` 是 Provider 只读发现接口：Workbench 模式返回 Workbench Agent，Sandbox 模式返回缓存与 Native 已发布 Agent；它不提供编辑能力。
- `/models` 使用模型 Provider / 定义中心契约（`mode: sandbox | workbench`），`/sandbox/models` 是 Agent 运行时模型配置，两者字段与写入路径不同。

## 决定

1. 后端统一 Native/Workbench 资产管理契约就绪前，不合并 `/agents` 与 `/sandbox/agents`、`/models` 与 `/sandbox/models` 入口，也不伪造统一接口。
2. 在现有入口显式标注边界：Agent 目录展示 Provider 来源（Native / Workbench / A2A / Sandbox 缓存）；Sandbox 模型、Skill、Agent 对 `assetKind=system` 展示「系统内置」标识并在管理端禁用编辑/删除操作（Connector 已有系统内置标识）。
3. 系统设置页只展示真实配置、连接状态与运行信息（`/api/system/status`），移除 DBOS、行锁、前端技术栈等硬编码工程说明，相关实现细节保留在工程文档。
4. 通过架构门禁固化：保留独立路由入口、系统内置资产只读标记与系统设置页产品化约束。

## 后果

- 用户在 Agent 目录只读发现当前 Provider 能力，在 Sandbox 管理入口维护可编辑资产，职责清晰且不出现两个可写事实源。
- Native 与用户资产在同一 Sandbox 资源入口中按 `assetKind` 区分，系统资产在 UI 与后端双重只读保护。
- 后续若后端提供统一的 Native 资产/Provider 契约，再基于新契约推进入口合并并更新本 ADR 与路由清单。
