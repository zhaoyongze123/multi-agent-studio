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

## 6. 证据溯源与推荐追问（#71 / PR3）
- **服务端来源引用**：最终回答（异步结果汇报、重新汇总）的 `citation` parts 仅由服务端依据真实 Run 快照、节点输出、`artifacts` 表与 Run 输出构建，不解析模型正文构造可点击的 `artifactId`/`runId`；`ConversationCitationPartSchema` 兼容扩展 `version`/`mimeType`/`sizeBytes`/`locator`。正文未写 `[n]` 时仍汇总展示服务端已核验的来源，正文内 `[n]` 仅绑定真实 citation 索引。
- **行内与汇总复用**：`InlineCitationBadge`（`[n]` 锚点）、`ResourceReferenceChip` Popover 与 `ResourceReferenceStrip`（可折叠「来源与依据」）复用现有组件；Popover 展示节点/调用/轮次、产物版本与文件定位（`定位：…`），并提供「追问此来源」。
- **文件来源定位**：按文件格式解析定位信息——PDF 页码（预览初始页）、Excel/CSV `Sheet1` + 行列范围（自动切换到对应 Sheet 并显示定位条）、Markdown 首个标题 + 行范围、JSON Path（树节点展开/高亮）、代码/文本行号范围；`TabbedSideWorkspace` 打开正确 `runId` 的产物标签与版本。
- **历史来源与无效来源**：点击历史消息来源始终使用 citation 自身 `runId` 定位节点/产物标签并同步检视上下文，不错误切换为最新 Run；Run 快照缺失/越权或产物不存在时展示 `ErrorState`/`EmptyState` 真实状态，不伪造预览；来源追问转统一 `ContextReference` 经服务端版本/归属校验，无效时返回 400 并提示。
- **推荐追问**：`Message.suggestedFollowups`（`SuggestedFollowup { id,label,prompt,intent,references? }`）为回答附加结构化内容，不混入 Markdown 正文；服务端在回答完成后基于最终回答与真实 Run 结果异步生成并持久化到 `messages.metadata`，不阻塞主回答、不调用模型、不产生额外工作流；结构化校验限制最多 3 条、字符长度、空值与重复；生成失败静默降级不显示。仅最新有效回答（最新助手消息、已完成、非流式、非只读应用）展示；点击只读追问复用现有发送链路，`execute` 追问标记「需确认」，经确认弹窗后携带 `confirmed=true` 发送（后端拒绝未确认执行请求）；刷新后从持久化消息恢复，不重复请求。

## 7. 信息架构与渐进式披露规范（UX Governance）

- **顶部单工作区开关**：Chat 顶部栏右侧只保留唯一「工作区」开关按钮（`toggle-workspace-btn`，统一桌面与移动端入口），负责展开或收起右侧 `TabbedSideWorkspace`；**禁止在顶部栏平级堆砌「产物与附件」「执行拓扑」等重复开关**。
- **上下文直达视图**：具体视图切换由右侧工作区内部标签管理，同时保留消息内点击附件、产物、引用来源、流程节点或「查看拓扑」时直接展开工作区并聚焦对应 Tab 的能力。
- **业务语义优先**：用户端展示节点名称、会话标题与操作结果，不向终端用户暴露原始 `nd_*`、`conv_*` 等内部技术标识；历史消息头保持单行对齐，操作按钮使用 `shrink-0` 防止窄屏换行错位。

## 8. Run 级工作台、会话级追问与交互收敛

- **Run 级执行拓扑（Run-scoped Workspace）**：
  - 固定会话级标签为 `产物与附件`（`files`）与 `执行记录`（`runs`）；执行拓扑按 `runId` 动态打开为 `topology:<runId>` 可关闭标签（同工作流多次执行自动编号区分），加载该 Run 锁定的 DSL 与快照；普通闲聊不创建拓扑标签。
  - 右侧顶部状态徽标仅对应当前检视的 `topology` / `node` / `artifact` 所属 Run；当用户正在查看某个历史 Run 资源时，新 Run 启动不得打断并覆盖当前检视标签。
- **会话级推荐追问（Conversation Follow-ups）**：
  - 推荐追问属于会话交互层，挂载于消息流底部与 `ComposerDock` 之间，仅展示当前最新一条已完成非流式回答的推荐，不进入历史消息气泡（复制/导出/引用不包含推荐追问）；点击非执行类推荐后填入输入框并聚焦，执行类推荐仍经确认弹窗后发送。
  - 推荐文案经语义完整性校验（去除章节编号前缀与未闭合括号截断片段）。
- **划选工具栏收敛与 Ghost Text Tab 预测输入**：
  - `SelectionToolbar` 收敛为唯一「引用追问」入口（保留后端 `MessageIntent` 与只读安全机制）。
  - `ComposerDock` 直接复用当前有效非执行类推荐追问作为灰色 Ghost Text（支持空输入框整条预测、前缀匹配补全、`Tab` 填入不自动发送、`Esc` 隐藏、IME 组词期间不拦截）。
