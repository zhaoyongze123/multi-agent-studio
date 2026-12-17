# 用户端应用广场与对话工作台契约（Portal & Chat Workspace）

> 对应路由：`/apps` 与 `/apps/:appId/chat/:conversationId?`（允许角色：全部已登录角色）。

## 1. 应用广场（`/apps`）
- 使用 `ContentLayout` + `PageHeader`（标题 `应用广场`，无副标题小字）。
- 仅请求并展示 `status=published` 的应用卡片；Loading 使用 `Skeleton`，Empty 使用 `EmptyState`，Error 使用 `ErrorState`（含重试）。

## 2. 对话工作台（`/apps/:appId/chat/:conversationId?`）
- **外层融合**：历史会话列表与「新建对话」位于外层 `PortalShell` 左侧边栏，**对话区内部不得再嵌套第二套历史侧栏**。
- **AI Elements 对话区**：
  - 居中阅读宽度（`max-w-3xl`），复用 `MessageScroller`（自动滚动 + 回到底部）、`MarkdownContent`（含代码块复制）、`PromptInput`（文件选择器、拖拽上传、移除、快捷建议）与 `SubagentTrace`（可折叠智能体过程摘要）。
  - Assistant 回复以自然语言业务结果为主，不再把后台状态卡片铺满对话区。
- **Codex 风格侧边多标签工作区（`TabbedSideWorkspace`）**：
  - 外层使用 `ResizablePanelGroup` 水平分栏，支持拖拽调宽（持久化至 `localStorage`）、最大化/还原、收起，以及不同会话与 Run 之间的动态标签隔离。
  - **固定标签**：`执行拓扑`（`WorkflowCanvas` `compact` 只读模式，隐藏 `MiniMap` 与设计器工具栏）与 `产物与附件`（统一列表）。
  - **动态标签（去重、可关闭）**：`node:<nodeId>`（`ExecutionInspector`）、`artifact:<artifactId>`（`ArtifactViewer`）、`attachment:<attachmentId>`（`AttachmentPreviewPane` + 下载）。
- **双向联动**：点击用户消息附件、汇报产物或 Subagent 步骤自动打开并聚焦右侧对应动态标签；点击只读拓扑节点同步打开 `node:*` 标签并在对话中保持高亮。
- **窄屏与暗黑模式**：`1440x900` Light 与 `1024x768` Dark 下均不得出现横向滚动条（`scrollWidth <= innerWidth`）。
