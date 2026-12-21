# AI Chat Interaction Design Specification（AI 对话交互设计规范）

> 本规范隶属六层设计系统 L3–L6 领域专项，统一约束 **Portal 对话工作台（`/apps/:appId/chat`）** 与 **Agent Sandbox Playground（`/sandbox/playground`）** 的对话交互体验、组件复用归属与跨端一致性。

---

## 1. 设计目标与双端边界

Multi-Agent Studio 的对话界面不是单纯的聊天气泡，而是承载「**自然语言对话 + 工具调用 + 多智能体协作 + 人工审批 + 产物工作区**」的一体化交互系统。

两类产品端必须**共享同一套底层运行时与基础交互组件**，仅在**信息密度与默认展开策略**上区分视图边界：

| 维度 | Portal（业务视图） | Sandbox Playground（技术诊断视图） |
| --- | --- | --- |
| 目标用户 | 业务人员 / 运营人员 | Agent 配置者 / 研发测试人员 |
| 底层基座 | `@assistant-ui/react` + `Streamdown` | `@assistant-ui/react` + `Streamdown`（强制一致） |
| 工具调用（`ToolCallCard`） | `mode="business"`：默认折叠为中文业务摘要条，点击按需展开入参/输出 | `mode="diagnostic"`：展示工具名、Connector、耗时，一键展开完整 JSON 入参/输出/错误 |
| 协作与拓扑 | 内嵌 `RunActivityTimeline` + 侧边 `TabbedSideWorkspace` | 侧边执行快照、Skills 加载明细与工具调用追踪 |
| 历史导航 | 多会话持久化（置顶、时间分组、搜索、重命名、删除） | 单调试会话模式（新建/清空重置），不做重复会话管理 |

---

## 2. 十二大功能模块规范

### 一、基础对话交互

1. **01. Thread Navigation · 会话导航**
   - 复用 `shadcn/ui Sidebar` + `DropdownMenu`。
   - 支持新建对话、关键词搜索（`Cmd/Ctrl+K` 聚焦）、**置顶（Pin）**、**按时间分组（置顶 / 今天 / 昨天 / 近 7 天 / 更早）**、重命名与二次确认删除。
   - 操作菜单按钮必须支持键盘焦点可达（`focus-visible` 可见），禁止仅依赖鼠标 `:hover`。

2. **02. Message Layout · 消息布局**
   - 居中阅读宽度 `max-w-3xl`，用户消息右对齐采用低饱和 `bg-[var(--muted)]` 气泡，助手消息左对齐采用无框/轻边框层次，避免双端气泡颜色分裂。
   - 展示清晰身份标识（主 Agent / 业务应用 / 调试 Agent）、发送时间与**单轮耗时**（如 `2.3s`）。

3. **03. Composer · 消息输入区**
   - 复用 `@assistant-ui/react` `ComposerPrimitive`（`Root` / `Input` / `AttachmentDropzone` / `Attachments` / `AddAttachment` / `Send` / `Cancel`）。
   - 支持多行输入、`Enter` 发送、`Shift+Enter` 换行、拖拽或粘贴文件附件、**按会话本地持久化草稿（`localStorage`）**、生成中一键停止与后台工作流状态条。

4. **04. Message Action Bar · 消息操作栏**
   - 复用 `ActionBarPrimitive.Root` + `ActionBarPrimitive.Copy` 封装统一 `MessageActionBar`。
   - 标准操作项：**复制**（复制真实业务结论或正文）、**重新生成/重试**、**导出 Markdown**、**反馈（赞/踩）**。Portal 与 Playground 均须提供基础操作能力。

### 二、AI 内容呈现

5. **05. Streaming Response · 流式响应**
   - 复用 `ThreadPrimitive.Viewport` 智能吸底与 `ThreadPrimitive.ScrollToBottom` 回到底部悬浮按钮，绝不抢占用户向上回看位置。
   - 流式输出期间向 `MarkdownContent`（`Streamdown`）传递 `isAnimating={true}`，同时展示明确的流式状态（生成中 / 已停止 / 执行失败）。

6. **06. Rich Content · 富内容展示**
   - 文本、表格、代码块统一交由 `Streamdown` 渲染。
   - 结构化业务结果通过 `BusinessResultCard` 呈现：自动提取核心定量指标渲染 **`KpiMetricStrip` 大数字指标卡**，对可对比数值列提供轻量 **SVG 柱状图（`MiniBarChart`）** 与表格切换，并通过 **`SourceCitations`** 将结论关联至具体节点、产物或附件。

7. **07. Attachments & Artifacts · 附件与产物**
   - 统一 `AttachmentItem` / `AttachmentChips` 条目样式，复用 `FilePreviewRenderer`（Streamdown / JSON 树 / SheetJS / PDF.js / 图片缩放）。
   - 产物视图（`ArtifactViewer`）支持**同名多版本切换（`v1` / `v2` / ...）**、一键下载与**文本/Markdown/JSON/CSV 产物工作区轻编辑（保存生成新版本）**。

### 三、Agent 执行交互

8. **08. Tool Call · 工具调用**
   - 统一收敛至 `@/components/blocks/ai-elements/ToolCallCard`（淘汰 Portal 静态标签与 Playground 私有卡片双轨实现）。
   - 必须展示工具名称、执行状态（`running` / `completed` / `failed`）、耗时、摘要，支持点击展开查看入参（Arguments）、输出（Result）与错误信息（Error）。

9. **09. Agent Collaboration · 多智能体协作**
   - 由 `RunActivityTimeline` + `AgentReportCard` 承担，严格遵循后端 `ExecutionEvent` 单调 `seq` 与 normalized invocation/group 投影。
   - 并行分组按计划序固定渲染、各成员独立流式更新；成功组与成功 Run 默认折叠，失败或待人工节点保持展开。

10. **10. Human-in-the-Loop · 人工介入**
    - 审批/复核类节点内嵌 `HumanTaskForm`（React Hook Form + Zod）并支持自然语言对话放行。
    - 主 Agent 参数澄清场景提供 **`ClarificationPromptCard` 结构化快捷选项/表单卡片**，降低用户手打参数名成本。

### 四、工作区与可靠性交互

11. **11. Workspace · 对话工作区**
    - 复用 `ResizablePanelGroup` + Radix `Tabs` + 只读 `WorkflowCanvas`（`TabbedSideWorkspace`）。
    - 支持水平拖拽分栏（宽度持久化）、最大化/还原、窄屏覆盖态（聊天区 `inert` + 焦点管理）、动态标签去重关闭以及「对话 ↔ 拓扑 ↔ 节点/产物/附件」双向定位。

12. **12. Lifecycle & Recovery · 生命周期与异常恢复**
    - 聊天区顶栏下方内置 **`ConnectionStatusBanner`**，SSE 断线/重连或异常时无需打开侧栏即可直观感知并触发立即重连。
    - 统一状态语义（`running` / `completed` / `waiting_human` / `reconnecting` / `failed` / `cancelled`），支持取消生成、取消后台工作流、失败单轮重试与历史零外部调用回放。

---

## 3. 六大横向设计规范

1. **视觉规范**：全量使用 Tailwind v4 语义变量（`--background` / `--card` / `--muted` / `--foreground` / `--primary` / `--destructive` / `--warning` / `--success` / `--border`），严禁硬编码 Hex/RGB 色值，保持 `lint:design` 零豁免。
2. **交互规范**：所有可点击控件使用原生 `<button>` / `<a>`，具备明确的 hover、focus-visible、active、disabled 状态与中文 `aria-label` / `title`。
3. **动效规范**：复用 CSS transitions 与 Lucide 图标反馈，严格尊重 `prefers-reduced-motion`（所有旋转/脉冲指示器均附加 `motion-reduce:animate-none`）。
4. **响应式规范**：`1440×900` 桌面端水平分栏，`< 1024px` 窄屏下侧边工作区自动切换为覆盖层，严禁横向溢出（`scrollWidth <= innerWidth`）。
5. **可访问性规范**：
   - 全局/会话快捷键：`Cmd/Ctrl+K` 聚焦历史搜索；`Esc` 关闭最大化工作区覆盖层或停止当前生成；`Enter` 发送、`Shift+Enter` 换行。
   - 覆盖层开启时自动对背景对话区设置 `inert` 并在关闭时恢复原焦点；连接横幅使用 `role="status"` / `aria-live="polite"`。
6. **内容规范**：业务视图默认隐藏原始 JSON、节点内部 ID、模型参数等技术字段，但允许通过展开 `ToolCallCard` 或点击 `SourceCitations` 下钻核验；技术诊断视图默认展示模型、配置快照、Skills 与完整工具 Trace。

---

## 4. 能力复用归属对照

| 设计模块 | 权威组件 / 复用归属 |
| --- | --- |
| 会话导航 | `PortalShell`（shadcn `Sidebar` + `DropdownMenu` + `groupConversationsByTime`） |
| 消息布局与流式响应 | `@assistant-ui/react`（`ThreadPrimitive`、`MessagePrimitive`）+ `MarkdownContent`（`Streamdown`） |
| 消息输入区 | `@assistant-ui/react` `ComposerPrimitive` + `localStorage` 草稿持久化 |
| 消息操作栏 | `MessageActionBar`（`ActionBarPrimitive.Root` + `ActionBarPrimitive.Copy`） |
| 富内容展示 | `Streamdown` + `BusinessResultCard` + `KpiMetricStrip` + `MiniBarChart` + `SourceCitations` |
| 附件与产物 | `AttachmentItem` + `FilePreviewRenderer` + `ArtifactViewer`（版本切换与轻编辑） |
| 工具调用 | `ToolCallCard` / `ToolCallList`（业务态与诊断态统一组件） |
| 多智能体协作 | `RunActivityTimeline` + `AgentReportCard` |
| 人工介入 | `HumanTaskForm`（RHF + Zod）+ `ClarificationPromptCard` |
| 对话工作区 | `TabbedSideWorkspace`（`ResizablePanelGroup` + Radix `Tabs` + `WorkflowCanvas`） |
| 生命周期与恢复 | `ConnectionStatusBanner` + `useRunStream` + `StatusBadge` |
| 统一内容分片渲染 | `MessagePartRenderer`（Main Agent 与 Sub-Agent 共用） |
| 可交互资源引用 | `ResourceReferenceChip` / `ResourceReferenceStrip`（文件 / 执行 / 业务对象三类） |

---

## 5. 协议边界与运行时隔离（DSML / 工具调用安全）

1. **运行时边界拦截**：所有 OpenAI 兼容流式推理出口（`server/llm-executor.ts`、`server/conversation-orchestrator.ts`、`server/sandbox-store.ts`、`apps/agent-test-service`）必须接入 `@studio/agent-protocol` 的 `ProtocolStreamSanitizer` 流式状态机，拦截 `<||DSML||...>`、`<｜DSML｜...>`、`<|DSML|...>`、`<tool_call>`、`<function_calls>` 等原始协议标记，严禁仅靠前端正则掩盖。
2. **绝不伪造工具执行**：文本流中意外泄露的协议片段不得触发工具执行，也不得渲染为“已完成”的工具调用卡片；合法工具调用仅来自结构化 SDK `tool_calls` 事件。
3. **技术诊断保留**：被拦截的原始片段通过 `protocolDiagnostics` 保存并仅在开发者模式（`ExecutionInspector`）中以异常告警块展示，业务视图（`BusinessResultCard`）将其排除在技术键白名单外。

---

## 6. 工作流消息内容层级与统一 Message Parts

1. **固定阅读顺序**：单次工作流任务消息严格按以下层级自上而下组织：
   - **① 主 Agent 任务导语**：一句话说明任务意图与执行安排；
   - **② 多 Agent 协作过程（`RunActivityTimeline`）**：卡片式可折叠容器，头部汇总状态与 `N 个 Agent · M 轮执行 · K 次返工`；运行中/待人工时自动展开，完成后默认折叠；
   - **③ 结构化业务结果（`BusinessResultCard`）**：核心结论、KPI 指标卡、对比图与明细表；
   - **④ 交付产物（`ArtifactViewer` / 交付清单）**：点击打开侧栏预览或下载；
   - **⑤ 可交互引用来源（`ResourceReferenceStrip`）**：关联真实文件、执行节点与业务单据；
   - **⑥ 唯一消息操作栏（`MessageActionBar`）**：消息级与执行级操作清晰分离，禁止同一消息内重复出现操作栏。
2. **主/子 Agent 渲染同构**：`ConversationMessagePartSchema` 统一定义 `text`、`tool_call`、`workflow_call`、`artifact`、`citation`、`structured_result` 六类分片；主 Agent 与子 Agent 汇报均经由 `MessagePartRenderer` 渲染，使子 Agent 自动具备 Markdown、表格、指标卡、工具调用与引用展示能力。

---

## 7. 三类真实身份驱动的资源引用（Resource References）

所有引用芯片（`ResourceReferenceChip`）必须绑定真实后端身份，严禁靠普通正文关键词猜测伪造：

| 引用类型 | 真实身份字段 | 交互行为 |
| --- | --- | --- |
| 文件引用（`artifact`） | `artifactId` + `runId` | 点击直接打开对应产物预览标签页 |
| 执行引用（`execution` / `node`） | `runId` + `nodeId` + `attempt` / `invocationId` | 点击高亮侧边拓扑对应节点并切换至节点详情 |
| 业务对象引用（`entity`） | `entityType`（`approval` / `batch`）+ `entityId` + `payload` | 点击弹出 Radix `Popover` 展示真实核验摘要与关联单号 |

---

## 8. 工作流副作用操作安全规范

为避免业务用户误点“重新生成”导致重复提交审批、重复写库或产生重复 Run：

- **普通文本回答**（无 `runId` 且非 `wakeup_summary`）：显示「复制 / 重新生成 / 导出 / 反馈」。
- **已完成工作流消息 & 后台唤醒汇总（`wakeup_summary`）**：**禁止显示「重新生成」**，改为只读的 **「重新汇总」**（`POST /api/conversations/:id/runs/:runId/resummarize`），基于既有 Run 快照重新生成归纳文本与引用，**零副作用、不新建 Run**。
- **失败 / 已取消工作流消息**：明确显示 **「重新执行任务」**（含确认意图），仅在此场景下重新发起任务。

---

## 9. 移动端自适应对话布局规范（`390×844`）

1. **禁止名称截断与徽标竖排换行**：全局 `Badge` 组件强制 `shrink-0 whitespace-nowrap`；协作时间线节点头部在窄屏采用「首行：完整 Agent 名称 + 状态徽标；次行：轮次与耗时（如 `第 2 轮 · 3.86s`）」结构。
2. **收紧嵌套缩进与防溢出**：移动端时间线嵌套缩进降至 `pl-2` / `pl-0`，所有长单号、批次号、文件名与正文容器统一使用 `break-words [overflow-wrap:anywhere]`，确保 `scrollWidth <= clientWidth`。
3. **业务化工具命名**：`ToolCallCard` 业务态优先映射中文业务名称（如 `query_outbound_batch_detail` → `查询出库批次明细`），原始技术工具名仅在展开明细时可见。
4. **顶栏与操作栏分级收纳**：移动端顶栏将工作流拓扑/明细等次级入口收纳至「工作区」Popover 菜单；消息操作栏保留高频主操作，其余次级操作收敛至 `更多` Popover 菜单。
5. **紧凑输入区与悬浮按钮避让**：移动端空闲 `Composer` 默认单行紧凑高度（`min-h-[30px]`），消息列表底部合理留白（`pb-6 sm:pb-8`），提升首屏阅读面积并避免 `ScrollToBottom` 遮挡正文。

---

## 10. 有序 Message Lifecycle、去卡片化与内联引用规范（核心工程支柱）

1. **有序 `Message Parts` 权威生命周期**：
   - `metadata.parts` 是单条 Assistant 消息的唯一渲染事实源，严禁覆盖初始回复、严禁维护独立影子内容、严禁在流式和回放阶段使用两套结构。
   - **连续任务场景**（Run 完成前未插话）：异步唤醒直接在同一条 Assistant 消息末尾幂等追加 `text(phase='conclusion', sourceRunId)`、`structured_result`、`artifact` 与 `citation`，并同步 `workflow_call.status`，严禁生成重复的第二条汇报消息。
   - **异步插话 / 多 Run 并发完成场景**（原消息之后已有新消息）：按时间顺序在对话底部追加新的 `wakeup_summary` Assistant 消息（携带 `sourceRunId` 与 `wakeupKey` 幂等键），绝不重排历史消息顺序。
2. **置顶身份头与单层渲染**：
   - 所有 Assistant 消息由统一容器置顶渲染身份头（头像 + 应用名 + 时间/耗时 + 状态 + 执行拓扑入口），严禁正文出现在身份头上方。
   - 嵌入在有序 `parts` 内的 `workflow_call` 仅渲染协作过程时间线（`RunActivityTimeline`），不重复渲染身份头、业务结果卡与操作栏。
3. **DSL 展示契约与去过度卡片化（Anti Over-cardification）**：
   - 严格消费 `VariableSchema.presentation.importance`（`hero` / `standard` / `detail`）与 `visibility`（`business` / `technical`）。
   - 技术字段（`idempotentReused`、`dataRevision`、`attempt`、`executionId`、`protocolDiagnostics` 等）严禁出现在业务视图，仅在开发者 Inspector 展示。
   - 业务结果区取消 4 格重卡片堆叠与默认弹出的柱状图：采用「最多 2–3 个轻量级 Hero Metrics（无边框大号数字）+ 单一去重紧凑 Description List + 轻量单行审批实体条 + 单一交付产物入口」。对比图表仅针对真实多行表格数据提供且默认折叠。
4. **正文内联引用与折叠来源面板**：
   - 正文结论中的 `[1]`、`[2]` 经安全锚点映射为可点击的 `InlineCitationBadge`（仅绑定真实 `citations` 索引，严禁编造），点击业务对象直接弹出快照 Popover，点击执行/文件直达定位或预览。
   - 消息底部的来源列表（`ResourceReferenceStrip`）默认折叠为 `来源与依据（N）`，按需展开，避免底部标签堆砌和产物重复展示。

---

## 11. AI Chat 内容渲染统一规范与多 Agent 三级渐进披露

### 11.1 四面收敛展示密度矩阵（4-Surface Density Matrix）

所有对话与执行视图统一通过 `MessagePartRenderer` 消费有序内容块（`text` / `tool_call` / `workflow_call` / `structured_result` / `business_entity` / `artifact` / `image` / `error` / `citation`），按展示语境（`surface`）控制信息密度：

| Surface | 宿主场景 | 展示职责与密度 | 技术字段与工具入参 |
| --- | --- | --- | --- |
| `reading` | 主对话流（`ConversationWorkspace`） | 自然语言优先 + 轻量 Hero Metrics + 单一去重 Description List + 超轻上标引用 + 审批/产物单行条 | 严禁暴露技术字段；底层 `start_workflow` 由协作时间线承载 |
| `compact` | 子 Agent 协作步骤（`RunActivityTimeline`） | 三级渐进披露：单一叙述 + 实时工具条 + 按需展开结构化表与工具参数，严禁叙述与 `output.summary` 重复 | 移动端强制单列键值（`grid-cols-1 sm:grid-cols-2`），工具参数按需展开 |
| `debug` | Sandbox Playground（`SandboxPlaygroundPage`） | 开发者单 Agent 调试，展示完整工具名、Connector、入参/出参及可重试错误块 | 默认展示技术工具标识与完整调用追踪 |
| `diagnostic` | 执行详情检查器（`ExecutionInspector`） | 节点按轮次全量诊断视图，显式呈现 Schema 隔离的 `技术诊断字段`（如 `dataRevision`、`idempotentReused`）与协议泄露告警 | 完整呈现技术字段与原始 JSON |

### 11.2 多 Agent 协作三级渐进式披露（3-Tier Progressive Disclosure）

1. **第一级（折叠摘要栏）**：展示协作总览（如 `协作过程 · 已完成 · 3 个 Agent · 2 轮执行 · 1 次返工`）。历史已完成的 Run 默认折叠；实时运行中自动展开，但用户在展开态下发生点击交互后锁定阅读位置，运行结束时禁止强行折叠打断阅读。
2. **第二级（按执行轮次分组）**：通过 `selectTimelineRounds` 按真实轮次组织（`第 1 轮 · 初始执行` → `触发返工 · <原因>` → `第 2 轮 · 整改复核`）。每个子 Agent 行仅展示身份头像、核心业务结论徽标、弱化技术完成态（图标 + 耗时）、单一自然语言叙述与内联可点击工具动作芯片（`ToolCallInlineStrip`）。
3. **第三级（按需业务语义展开，彻底移除固定「结构化结果」开关）**：
   - **不再展示固定的「结构化结果」按钮**：子 Agent 仅在 `compact` 展示面存在真实非空明细表（如 `异常明细（1 条）`、`评审发现项（1 条）`）或 Schema 显式声明 `surfaces: ['compact']` 时，按业务语义呈现可展开表格/字段；无增量数据时保持极简，零多余控件。
   - **工具调用运行中 vs 已完成策略**：存在 `running` 或 `failed` 调用时，严格保留完整真实调用顺序与状态，绝不聚合隐藏当前执行动作；全部完成后才允许对超出 3 项的已完成操作聚合为 `+N 项操作`。
   - **原始结构化数据与完整 I/O**：统一收口至「查看详情」→ `ExecutionInspector`（`diagnostic` 展示面）。

### 11.3 三层状态体系（3-Tier Status Taxonomy）

状态语义单一事实源定义于 `@studio/contracts`（`ENTITY_STATUS_TAXONOMY` / `resolveEntityStatusMeta`）：

| 状态层级 | 含义 | 典型值与视觉语义 |
| --- | --- | --- |
| `execution`（技术执行态） | 引擎/节点是否运行完成 | `running`（蓝色旋转）、`failed`（红色强提示）；子 Agent `succeeded` 降噪为弱化勾选图标 + 耗时 |
| `outcome`（业务结论态） | 业务核验或风控判断结果 | `核验通过`（success）、`需整改`（danger）、`高风险`（danger）；在子 Agent 头部优先于技术 `succeeded` 展示 |
| `entity`（业务对象态） | 审批单/评审单/决策简报等业务单据生命周期 | `submitted`（`已提交` · `info` 蓝色）、`pending`（`待审批` · `warning`）、`approved`（`已批准`/`已定稿` · `success` 绿色）、`rejected`（`已驳回` · `danger`） |

### 11.4 纯 Schema 驱动与数据可信边界（Zero Hardcoding & Data Trustworthiness）

- `VariableSchema.presentation` 声明式定义 `label`、`format`、`unit`、`precision`、`order`、`importance`、`visibility`、`surfaces`（`reading` / `compact` / `diagnostic`）、`thresholds`（数值阈值着色规则）、`emptyLabel`、`entityType`、`entityTitle`、`entityStatusKey`、`columns` 与 `fields`，并支持自动回退读取 `jsonSchema.items.properties`。
- 前端禁止硬编码特定业务流程的字段翻译字典、单位字典、正则阈值着色或单据类型；切换任意新业务流程（出库核算、研发方案评审、经营简报、理赔工单等）零前端定制即可正确渲染 Hero Metrics、紧凑键值列表、明细表与通用业务对象交互条。
- **数据可信边界**：Zod 仅校验数据结构契约；展示层的业务指标数值、表格明细与业务单据 ID 严格绑定后端 Runtime 校验后的 `Structured Output` 与真实工具结果引用，严禁模型在文本中编造数值替代权威结果。
- **信息增量判断**：严格采用确定性规则（`presentation.surfaces`、实际数据类型、非空明细行数与 `narrative` 优先于 `headline` 兜底），不做复杂的自然语言语义相似度去重。

### 11.5 超轻精准引用（Precision Citations）

- 正文内联引用采用极简圆角上标数字（`1`、`2`、`3`），保持中文阅读流连贯。
- 任意引用类型（`execution` / `entity` / `artifact` / `attachment`）点击均弹出 Radix `Popover`：执行引用展示 Agent 名称、轮次（`第 N 轮`）、数据版本（`vN`）、当轮摘录、关键指标与 `定位该轮执行` 入口；产物引用同时提供 `预览文件` 与 `下载文件`。


