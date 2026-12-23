# 产品与业务规则

本文件定义产品定位、用户任务与资源生命周期。详细交互见 [DESIGN](DESIGN.md)，数据不变量见 [CONTRACTS](CONTRACTS.md)。路由入口：[App.tsx](../apps/frontend/src/App.tsx)，权限以服务端 Guard/Controller 和负例为准。

## 产品定位

Multi-Agent Studio 是**通用多智能体协作与应用构建平台**（General-purpose Multi-Agent Collaboration & Application Platform），不是 Workbench 的附属扩展应用。

- 核心能力：将不同来源的 Agent 组织起来，通过确定性流程与自主协作完成复杂任务，并以应用形式交付给最终用户。
- 产品形态：**Studio**（构建、配置、调试、治理）+ **Chat**（使用、协作、任务交付）双端。
- 核心领域：Agent Integration（统一接入）、Agent Orchestration（确定性流程与自主协作）、Execution Governance（执行/上下文/产物/权限/状态）、Application Delivery（应用交付）。模型管理、Skills、Connectors、Sandbox 是支撑核心领域的基础能力。
- 架构原则：Provider-agnostic、Runtime-independent、Resource-centric、Hybrid Orchestration、Capability-driven、Application-oriented、Reuse-first。

### 两种平等部署形态

| 部署形态 | Provider | 能力边界 |
|---|---|---|
| 独立运行模式（Standalone / Native） | 内置 Native Runtime（Agents SDK + MCP + Sandbox 隔离） | 完整 Agent、模型、Skills、Connectors、Playground、流程编排与执行治理 |
| 平台集成模式（Integrated / External） | Provider Adapter（当前 Workbench、A2A 等） | 复用外部 Agent 资源进行协作编排、应用构建与运行治理；资源编辑能力由外部 Provider 实际 Capabilities 决定 |

Native 与 External 是平等部署形态，不是正式/测试环境的区别；当前不强制混合运行或运行时热切换。

## 产品信息架构

管理端按业务资源组织，不按 Provider 或运行时实现组织（Single Entry Point / Resource-centric Design / Capability-driven UI）：

| 导航分组 | 页面 | 说明 |
|---|---|---|
| 工作台 | Dashboard、待办中心 | 全局运行概览与待处理事项 |
| 应用与构建 | 应用管理、流程中心（含流程设计器内测试） | 应用交付与确定性流程编排；流程测试在流程设计器内以 Sheet/侧栏完成，不设独立测试台 |
| 资源管理 | Agent 管理、模型管理、Skills、Connectors、Playground | 同一领域资源唯一入口；Native 模式完整管理，External 模式按真实 Provider 能力展示或隐藏 |
| 运行与治理 | 执行中心、用户与权限 | 持久化执行记录、实时监控、历史回放与权限治理 |
| 系统设置 | 平台接入、通用设置 | Provider 接入模式/运行信息与平台连通性设置 |

Agent 管理统一展示 Native 与外部接入 Agent：查看详情与参与工作流对两类资源均开放，配置 Prompt/模型/Skills 及新建删除等写操作由资源来源与 Provider 能力决定；后端独立执行权限与能力校验，不依赖前端隐藏按钮。

## 角色与入口

| 角色 | 使用目标与主要入口 |
|---|---|
| end_user | /apps 发现已发布应用 → /apps/:appId/chat 多轮对话 → 按需查看执行、产物 → 本人授权的审批 |
| designer | /workflows、/studio、/applications、/agents：建模、校验、流程内调试、发布、绑定应用；可进入用户端 |
| operator | /、/executions、/inbox、/replay：运行监控及人工介入；应用/流程只读，禁止修改 DSL |
| admin | 全部管理能力，/users、/settings（通用设置、平台接入）、模型管理、资源管理；账号和权限治理 |

管理端与用户端独立导航，统一账号菜单；终端用户禁止管理端，非 admin 禁止用户管理。每个对象的读取/写入/事件订阅均需服务端授权；拥有角色不自动意味着跨租户权限。禁用用户拒绝访问，至少保留一个 active admin。

## 生命周期与状态

- Workflow：draft → published → archived；编辑发布资源仅改变草稿，Run 锁定不可变 WorkflowVersion；恢复按已发布版本存在性；已发布不得硬删，任何 Application 或 Run 引用返回 409，使用归档。流程设计器内测试运行使用草稿版本并标记 `studio_test`，不污染正式业务统计。
- Application 与 Native Agent：draft / published / disabled / archived；保存草稿不改变已发布配置；发布版本显式生效。停用/归档不再接受新调用，历史记录保留；Agent 被有效应用/流程引用时阻止停用/归档；删除先验证依赖。Application 有历史会话/执行或仍发布时禁止硬删。外部 Provider Agent 由 Provider 管理，Studio 只读发现。
- Model Provider 与 Model Definition：数据库驱动动态资源；供应商与模型均可启停，连接健康、启用状态与凭证配置状态分别展示；API Key 仅服务端加密存储与解密使用，不回传前端/日志/Agent；默认模型全局唯一；配置修改即时生效无需重启。
- Conversation 属于 Application 与创建人。消息是服务端持久化事实，允许流式终态更新，不可由前端篡改；一次会话 0..N Runs，Run 绑定启动版本、调用/轮次/产物身份。历史 Actor 快照优先，后续名称头像改动不应覆写历史身份。
- Run：等待、运行、人审、终态（失败/完成/取消）；终态不假装继续流转。HumanTask：服务端校验归属、状态与幂等，重复/并发冲突明确返回。运行记录保留审计。
- ResourceAvatarDto 共用头像契约；ResourceAvatar/AvatarPicker/AgentPicker 为统一渲染、配置与选择入口。图片需校验 MIME、大小，失败回退预设。

## 业务验收

管理端完整链路：新建→校验→保存→发布→配置应用→流程设计器内测试→归档/恢复/安全删除；用户端：发现→会话→缺参追问→按需执行→真实协作轨迹→人工确认→结果与受控下载。业务完成不等于审批通过。示例出库计算→独立维护核验→失败返工→通过发起审批，仅作为测试/演示，通用引擎禁止客户硬编码。

每次功能 Issue 声明角色、入口、成功/失败路径、权限、生命周期、真实副作用与独立业务断言。
