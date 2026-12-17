# 用户端应用广场与对话工作台契约（Portal & Chat Workspace）

> 对应路由：`/apps` 与 `/apps/:appId/chat/:conversationId?`（允许角色：全部已登录角色）。

## 1. 应用广场（`/apps`）
- 使用 `ContentLayout` + `PageHeader`（标题 `应用广场`，无副标题小字）。
- 仅请求并展示 `status=published` 的应用卡片；Loading 使用 `Skeleton`，Empty 使用 `EmptyState`，Error 使用 `ErrorState`（含重试）。
- 每张卡片展示应用图标、名称、状态徽章、业务描述与「进入对话」按钮。

## 2. 对话工作台（`/apps/:appId/chat/:conversationId?`）
- **外层融合**：历史会话列表与「新建对话」位于外层 `PortalShell` 左侧边栏，**对话区内部不得再嵌套第二套历史侧栏**。
- **中间对话区**：
  - 顶部紧凑页头：当前应用名称 + 「执行拓扑」展开/收起按钮。
  - 消息流居中阅读宽度（`max-w-3xl`）：用户消息右对齐气泡；Agent 汇报使用 `AgentReportCard` 左对齐展示，实时渲染各 Agent 节点状态、摘要、产物标签与内联 `HumanTaskForm`（不默认勾选通过）。
  - 底部输入区：支持 `Enter` 发送、`Shift+Enter` 换行，发送中防重复提交。
- **右侧执行面板（`ExecutionSidePanel`）**：
  - 复用 `useRunStream`、`WorkflowCanvas` 与 `ExecutionInspector`。
  - **双向联动**：点击 `AgentReportCard` 中任意节点/产物标签自动展开右侧面板并选中对应节点；在画布点击节点同步高亮汇报卡片对应步骤。
- **窄屏与暗黑模式**：`1024x768` 下展开拓扑不得导致页面出现横向滚动条（`scrollWidth <= innerWidth`）。
