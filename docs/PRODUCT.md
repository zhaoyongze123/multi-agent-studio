# 产品与业务规则

本文件定义产品目标、用户任务与资源生命周期。详细交互见 [DESIGN](DESIGN.md)，数据不变量见 [CONTRACTS](CONTRACTS.md)。路由入口：[App.tsx](../apps/frontend/src/App.tsx)，权限以服务端 Guard/Controller 和负例为准。

## 产品形态

Workbench 管理和执行单 Agent；Studio 组织已有 Agent 形成确定性业务协作，以主 Agent 对话为统一入口，按需触发 Workflow，持续跟踪 Run、人工介入与产物。闲聊/结果追问不等于重新执行；测试 Sandbox 不代表真实 Workbench。

| 角色 | 使用目标与主要入口 |
|---|---|
| end_user | /apps 发现已发布应用 → /apps/:appId/chat 多轮对话 → 按需查看执行、产物 → 本人授权的审批 |
| designer | /workflows、/studio、/applications、/agents：建模、校验、调试、发布、绑定应用；可进入用户端 |
| operator | /、/executions、/inbox、/replay：运行监控及人工介入；应用/流程只读，禁止修改 DSL |
| admin | 全部管理能力，/users、/settings；账号和权限治理 |

管理端与用户端独立导航，统一账号菜单；终端用户禁止管理端，非 admin 禁止用户管理。每个对象的读取/写入/事件订阅均需服务端授权；拥有角色不自动意味着跨租户权限。禁用用户拒绝访问，至少保留一个 active admin。

## 生命周期与状态

- Workflow：draft → published → archived；编辑发布资源仅改变草稿，Run 锁定不可变 WorkflowVersion；恢复按已发布版本存在性；已发布不得硬删，任何 Application 或 Run 引用返回 409，使用归档。
- Application 与 Sandbox Agent：draft / published / disabled / archived；保存草稿不改变已发布配置；发布版本显式生效。停用/归档不再接受新调用，历史记录保留；Agent 被有效应用/流程引用时阻止停用/归档；删除先验证依赖。Application 有历史会话/执行或仍发布时禁止硬删。Workbench Agent 由 Provider 管理，Studio 只读发现。
- Conversation 属于 Application 与创建人。消息是服务端持久化事实，允许流式终态更新，不可由前端篡改；一次会话 0..N Runs，Run 绑定启动版本、调用/轮次/产物身份。历史 Actor 快照优先，后续名称头像改动不应覆写历史身份。
- Run：等待、运行、人审、终态（失败/完成/取消）；终态不假装继续流转。HumanTask：服务端校验归属、状态与幂等，重复/并发冲突明确返回。运行记录保留审计。
- ResourceAvatarDto 共用头像契约；ResourceAvatar/AvatarPicker/AgentPicker 为统一渲染、配置与选择入口。图片需校验 MIME、大小，失败回退预设。

## 业务验收

管理端完整链路：新建→校验→保存→发布→配置应用→调试→归档/恢复/安全删除；用户端：发现→会话→缺参追问→按需执行→真实协作轨迹→人工确认→结果与受控下载。业务完成不等于审批通过。示例出库计算→独立维护核验→失败返工→通过发起审批，仅作为测试/演示，通用引擎禁止客户硬编码。

每次功能 Issue 声明角色、入口、成功/失败路径、权限、生命周期、真实副作用与独立业务断言。
