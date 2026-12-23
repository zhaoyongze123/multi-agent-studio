# 0013 统一资源信息架构、Dashboard 复用与数据库驱动模型注册表

- 状态：已采纳
- 日期：2026-12-23
- 相关：[0011 Native 资产与 Provider 边界](0011-native-asset-and-provider-boundary.md)、[0012 管理端完整应用基座迁移](0012-admin-full-app-host-migration.md)、[架构](../ARCHITECTURE.md)、[设计](../DESIGN.md)、[数据治理](../DATA_GOVERNANCE.md)

## 背景

平台已从 Workbench 协作扩展演进为独立的通用多智能体协作与应用构建平台，Workbench 是可选外部 Provider。此前管理端存在两套资源入口（Agent 目录 / Agent 配置、模型管理 / 模型配置）、独立流程测试台、以及模型配置双写事实源（`model_providers`/`model_definitions` 与 `sandbox_models`）和供应商环境变量兜底，与产品定位和 Capability-driven UI 不一致。

## 决定

1. **信息架构按业务资源组织**：导航为 工作台（Dashboard、待办中心）｜应用与构建（应用管理、流程中心）｜资源管理（Agent 管理、模型管理、Skills、Connectors、Playground）｜运行与治理（执行中心、用户与权限）｜系统设置（平台接入、通用设置）。同一领域资源仅保留一个管理入口；历史 `/sandbox/agents`、`/sandbox/models`、`/workspace` 仅保留重定向。
2. **统一 Agent 管理**：`/agents` 在 Native 模式组合可编辑 Native Agent 与只读外部接入 Agent；External 模式仅按真实 Provider 能力只读发现，不展示无效操作；后端 `/api/sandbox/*` 独立执行能力与角色校验。
3. **统一模型注册表**：`model_providers` + `model_definitions` 为唯一事实源，历史 `sandbox_models` 启动时幂等前向迁移并保留原模型 ID；`ModelsService.resolveRuntimeModel` 统一供 Chat 主 Agent、Native Agent、Workflow Agent 与 Playground 解析，移除供应商环境变量配置兜底；API Key 仅服务端 AES-256-GCM 加密存储与解密使用；自定义 Base URL 执行 SSRF 校验、权限校验与审计；连接测试区分启用状态、凭证配置状态与连接健康状态；支持模型发现拉取并保留手动添加；配置动态生效无需重启；模型管理写接口在 External 模式由服务端拒绝。
4. **Dashboard 完整复用上游**：复用 `satnaing/shadcn-admin@de00d9a` 官方 Dashboard 页面布局与 recharts 图表，替换为真实 30 天聚合业务指标；补齐 `/api/dashboard` 真实聚合字段（排除 `studio_test`），禁止随机演示数据与自研重复图表。
5. **流程测试内聚**：取消独立流程测试台导航与页面，测试能力整合在流程设计器 `StudioTestConsole`，复用真实 Workflow Engine / Agent Provider / ArtifactStore / 事件协议，草稿测试不污染正式统计。
6. **Provider 三层边界**：Provider Integration（后端 Adapter）、Provider Configuration（已注册 Provider 运行配置）、Resource Management（统一资源入口）分离；不做通用协议转换器或可视化 Adapter 编辑器，不强制混合运行。

## 后果

- ADR 0011 中「保留独立入口」的决定由本 ADR 取代；系统内置资产只读与系统设置产品化约束继续有效。
- 架构门禁改为校验统一入口、资源管理分组与禁止重复入口；`features/sandbox/models` 与 `features/workspace` 删除。
- 后续新增外部 Provider 仍需后端 Adapter 实现并声明真实 Capabilities，前端仅按能力渲染。
