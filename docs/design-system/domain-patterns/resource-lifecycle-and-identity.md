# 应用与 Agent 资源生命周期及品牌身份规范

本规范定义 Multi-Agent Studio 中 **Application（应用）** 与 **Agent（智能体）** 的统一资源基础信息、品牌头像体系、四态生命周期管理、版本发布隔离、引用冲突保护与历史执行身份快照契约。

## 1. 职责边界（Studio vs. Provider）

| 能力域 | 权威归属 | 说明 |
| --- | --- | --- |
| Application（应用）生命周期与品牌配置 | Studio | 负责基础信息、头像、主 Agent 绑定、工作流能力集合、欢迎语/推荐问题、可见范围与版本发布 |
| Workflow（工作流编排） | Studio | 负责 DAG 编排、节点指令、条件路由与版本发布 |
| Agent（智能体）配置与生命周期 | 当前激活 Provider（生产环境 Workbench / 开发环境 Agent Sandbox） | Studio `/agents` 仅做只读发现；Sandbox `/sandbox/agents` 负责开发期全生命周期配置与 Playground 调试 |

## 2. 统一基础信息与品牌身份体系

Application 与 Agent 共享统一的 `ResourceAvatarDto` 契约：

- `kind: 'preset'`：精选语义图标（`layers`, `sparkles`, `calculator`, `shield-check`, `stamp`, `bar-chart-3`, `compass`, `scale` 等）+ 8 套浅/深色可访问语义色系（严格遵守设计 Token，禁止硬编码裸色值）。
- `kind: 'image'`：通过 `POST /api/assets/avatars` 上传的 1:1 裁剪图片（客户端 Canvas 256×256 裁剪，服务端校验 MIME 与体积并返回 `/api/assets/avatars/:id` 不可变静态地址），支持更换与恢复默认；加载失败自动降级回退至预设图标。

### 统一复用的唯一组件

- `ResourceAvatar`：唯一头像渲染组件，统一复用于：
  1. 应用广场（`AppsPortalPage`）
  2. 对话顶栏、欢迎页与 Assistant 身份栏（`ConversationWorkspace`）
  3. 协作时间线子 Agent 步骤（`RunActivityTimeline`）
  4. 执行拓扑与设计画布节点（`WorkflowNodeCard`）
  5. 应用管理表、Sandbox Agent 卡片、只读 Agent 目录、Sandbox Playground 与 `AgentPicker`
- `AvatarPicker`：统一头像配置器（预设图标/色系 + 上传/1:1 Canvas 裁剪/更换/恢复默认）。
- `AgentPicker`：统一可搜索 Agent 选择器，展示头像、名称、简介、版本与来源。

## 3. 四态生命周期与版本隔离

Application 与 Sandbox Agent 采用一致的四态模型：

1. **草稿 (`draft`)**：新建默认状态，自由编辑配置与调试；不对外正式暴露。
2. **已发布 (`published`)**：正式可用并锁定发布版本（`v1`, `v2`, ...）。
   - 编辑已发布资源时，修改仅写入草稿字段并标记 `hasUnpublishedChanges = true`，不影响线上已发布配置（`publishedConfigSnapshot`）及运行中任务。
   - 显式点击「发布新版本」后生成递增不可变版本记录并生效。
3. **已停用 (`disabled`)**：禁止新的调用/对话/消息，保留全部历史对话与执行记录（只读回放）。
   - 停用 Agent 前检查是否仍被未归档 Application 或 Workflow 节点引用；存在引用时返回 **409 Conflict**。
4. **已归档 (`archived`)**：退出常规使用范围，保留审计与历史回放。
   - 归档 Agent 前同样执行引用检查（409 冲突保护）。
5. **删除 (`DELETE`)**：
   - Agent 仍被任何应用或工作流引用时返回 **409 Conflict**。
   - Application 处于已发布状态或存在历史对话/执行记录时返回 **409 Conflict**，引导改为停用或归档。

## 4. 历史执行身份不可变快照

每次工作流启动时，服务端通过 `captureRunActorSnapshots(dsl)` 在 `RunSnapshot.actorSnapshots` 中固化参与节点的 `{ id, name, summary, avatar, version, source }`。

- 历史回放与协作时间线优先读取 `snapshot.actorSnapshots`，再回退至实时目录；
- 后续修改 Agent 头像/名称或停用/归档 Agent，绝不篡改历史执行记录中的身份呈现。

## 5. 协作时间线渐进式披露补充

- 子 Agent 步骤将「工具调用（N）」与「结构化结果」拆分为两个独立的内联展开开关，避免混合展开造成信息过载；
- 普通顺序连线（无条件标签且非返工）默认在时间线中抑制，仅保留条件分支命中（`命中分支 · ...`）与返工横幅（`触发返工 · ...`）；
- 审批单等业务对象条支持点击弹出真实业务对象详情 Popover，并可直达执行拓扑检查。
