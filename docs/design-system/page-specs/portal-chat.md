# 用户端应用广场与对话工作台契约（Portal & Chat Workspace）

> 对应路由：`/apps` 与 `/apps/:appId/chat/:conversationId?`（允许角色：全部已登录角色）。

## 1. 应用广场（`/apps`）
- 使用 `ContentLayout` + `PageHeader`（标题 `应用广场`，无副标题小字）。
- 仅请求并展示 `status=published` 的应用卡片；Loading 使用 `Skeleton`，Empty 使用 `EmptyState`，Error 使用 `ErrorState`（含重试）。

## 2. 对话工作台（`/apps/:appId/chat/:conversationId?`）
- **外层融合**：历史会话列表与「新建对话」位于外层 `PortalShell` 左侧边栏，**对话区内部不得再嵌套第二套历史侧栏**。
- **AI Chat 对话区（`@assistant-ui/react` + 领域呈现）**：
  - 居中阅读宽度（`max-w-3xl`），完整复用 `@assistant-ui/react`（`ThreadPrimitive`、`ComposerPrimitive.AddAttachment`/`Send`/`Cancel`、`ThreadPrimitive.If`、`AttachmentPrimitive`、`ActionBarPrimitive.Copy`、`MessagePrimitive.Parts`）及 `MarkdownContent`（`Streamdown`）。已淘汰旧自研 `MessageScroller`、`PromptInput`、`SubagentTrace`。
  - 使用 `RunActivityTimeline` 展示事件驱动的多智能体协作过程（运行中自动展开、完成后自动折叠并保留完整历史，不抢占向上滚动位置），使用 `BusinessResultCard` 基于 Workflow `outputSchema` 呈现真实业务结论与 `AttachmentItem` 统一附件/产物条目；Assistant 消息复制操作复制实际业务结论而非初始占位语。
- **Codex 风格侧边多标签工作区（`TabbedSideWorkspace`）**：
  - 外层使用 `ResizablePanelGroup` 水平分栏（窄屏 `< 1024px` 下切换为全宽工作区视图避免挤压），支持拖拽调宽（持久化至 `localStorage`）、最大化/还原、收起，以及不同会话与 Run 之间的动态标签隔离（历史 `node`/`artifact` 标签按 `tab.runId` 独立查询快照，不中断当前活跃 Run 订阅）。
  - **固定标签**：`执行拓扑`（`WorkflowCanvas` `compact` 只读模式 + 统一 ELK `DOWN` 布局，隐藏 `MiniMap` 与设计器工具栏）与 `产物与附件`（统一列表）。
  - **动态标签（去重、可关闭）**：`node:<runId>:<nodeId>`（`ExecutionInspector`）、`artifact:<artifactId>`（`ArtifactViewer`）、`attachment:<attachmentId>`（`AttachmentPreviewPane` + 下载）。
- **双向联动**：点击用户消息附件、汇报产物或 Subagent 步骤自动打开并聚焦右侧对应动态标签；单击只读拓扑节点在对话中聚焦并高亮对应活动，双击打开 `node:<runId>:<nodeId>` 详情标签。
- **窄屏与暗黑模式**：`1440x900` Light 与 `1024x768` Dark 下均不得出现横向滚动条（`scrollWidth <= innerWidth`）。

## 3. 执行呈现升级（#55，增量实施）
- 一次 Run 对应一次业务响应，不虚构全局主 Agent。普通 Agent 使用轻量头像、名称、正文、状态及留白，不以独立卡片堆砌。
- 当前事件可定位的 node/attempt 内，文本按真实工具/产物边界分段，工具与产物归入所属 Agent，既有历史缺失事件时诚实降级；手动折叠优先于普通自动行为，待处理人工任务保持可见。
- 当前切片仍按 node/attempt 识别执行实例，尚未提供 Supervisor 成员调用级身份、动态并行委派、分组与调用级 Inspector、完整上游工具事件或持久化恢复验收；不得视为 #55 完成。后续按 Issue 契约继续收敛至单一层级化投影。
