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
  - **动态标签（去重、可关闭）**：`node:<runId>:<nodeId>:<invocationId|attempt|all>`（`ExecutionInspector`）、`artifact:<artifactId>`（`ArtifactViewer`）、`attachment:<attachmentId>`（`AttachmentPreviewPane` + 下载）。
- **双向联动**：点击用户消息附件、汇报产物或 Subagent 步骤自动打开并聚焦右侧对应动态标签；单击只读拓扑节点在对话中聚焦并高亮对应活动，双击打开 `node:<runId>:<nodeId>:<invocationId|attempt|all>` 详情标签。
- **窄屏与暗黑模式**：`1440x900` Light 与 `1024x768` Dark 下均不得出现横向滚动条（`scrollWidth <= innerWidth`）。

## 3. 执行呈现升级（#55）
- 一次 Run 对应一次业务响应，普通 Agent 使用轻量头像、名称、正文和状态；文本、工具及产物按真实调用和 part 身份归属。Supervisor 的规划、委派组和后续汇聚按事件序列呈现。
- 并行组在派发前持久化有序成员计划；成员按计划顺序显示，独立更新，不按完成时间排序。同一 Agent 的多次委派拥有独立调用。
- 成功组默认折叠，成功 Run 默认折叠，失败或待人工保持可见；点击阶段标题定位拓扑，独立详情按钮打开对应 invocation。旧历史缺少事件时只显示实际可恢复的数据。
- 新执行使用共享 reducer 中的 normalized invocation/group 与轻量 transition 投影，旧历史使用既有事件投影。复用 assistant-ui、Streamdown、状态组件和 Inspector。未开放的 Workbench 工具、取消和远端恢复能力单独验证，不以测试服务替代。

## 4. 基础契约与权限边界（#67 / PR1）
- 发送消息可携带 `references`（消息片段/产物/执行记录/附件，服务端校验归属、版本与摘录一致后持久化）与 `intent`（`ask` 默认；`explain`/`summarize`/`translate`/`rewrite`/`regenerate`/`resummarize` 为只读；`execute` 为明确重新执行）。引用与意图不替代权限校验。
- 前端每次逻辑发送生成 `clientRequestId` 幂等键；重复提交同一请求不会重复写入消息或启动任务。
- 只读意图不产生业务副作用：Sandbox 仅允许查询类工具与附件读取；正式 Workbench 模式暂无法保证远端 Action 只读隔离，只读操作安全禁用（403），待平台能力开放。
- 终端用户仅能访问自己创建的会话、消息、附件、产物与 Run；越权请求返回 403。

## 5. 消息引用与局部交互（#69 / PR2）
- 划选工具栏复用 `SelectionToolbarPrimitive.Root`/`Quote`：仅助手消息已完成的 Markdown 正文（`[data-aui-quote-selectable]` 内层可选区）可引用；用户消息、业务卡片、工具调用、操作栏与流式变化内容不建立固定引用；跨消息选区不触发工具栏；Escape 关闭工具栏；普通复制不受影响。
- 局部操作（解释/总结/翻译/改写/扩写）复用同一发送链路并携带 `references`（`kind=message` 来源消息 ID + 摘录）与对应 `intent`，只读意图不触发业务流程。
- 整条回答引用通过 `composer.setQuote()` 写入；输入框上方复用 `ComposerPrimitive.Quote`/`QuoteText`/`QuoteDismiss` 展示预览与取消；新引用替换旧引用时保留已输入文字，不自动发送。
- 已发送引用复用 `MessagePrimitive.Quote` 展示（点击定位原消息并高亮，原消息缺失时提示）；引用与草稿文本、附件一起随 `ComposerDraft` 持久化，会话切换互不串入，发送失败与页面重载可恢复。
- 引用摘录由服务端按来源消息归属与内容一致性二次校验（兼容 Markdown 渲染后的纯文本摘录）。
