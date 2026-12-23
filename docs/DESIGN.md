# 产品设计与交互验收

前端唯一现行视觉/交互规则，产品角色见 [PRODUCT](PRODUCT.md)，开源复用流程见 [DEVELOPMENT](DEVELOPMENT.md)。这里描述应满足的体验，不表示当前每一项已通过。

## 全站原则

Content First / Flat by Default / Progressive Disclosure：普通文本、工具活动与列表不默认套 Card；用对齐、缩进、字重与留白表示层级。用户气泡、代码块可用轻背景；输入框、审批表单、独立对象可用单一边框；Popover/Dialog/Drawer 使用官方浮动层。不重复嵌套预览标题/边框，不用颜色或装饰徽章替代真实语义。
- 语义 token（index.css / lib/motion.ts）；浅深色一致、清晰焦点、可访问名称、键盘导航、文本对比；图标动作有 Tooltip，不以 hover 作为唯一入口。
- 页面标题简洁，无解释性填充；Loading/Empty/Error/403 分离，后台刷新失败保留真实旧数据并提示过时；不展示内部 ID、异常堆栈、假成功、假指标。
- 管理端 AppShell、用户端 PortalShell 共用 UserAccountMenu（左下角、主题与按角色切换入口）；侧栏折叠居中、长标题截断、菜单可达；禁重复历史列表/顶部主题开关。
- 管理列表优先复用 DataTable、RHF/Zod、官方 Dialog/Sheet；DataTable 默认将筛选/排序/分页同步到 URL，服务端分页使用 `serverPagination`，移动端卡片行操作保证键盘可达与触控尺寸；流程按角色/状态操作，删除冲突显示 409 原因并引导归档；用户管理服务端确保最后 active admin 不被禁用。
- **Capability-driven UI（能力驱动的用户界面）**：Native 是平台内置的正式 Agent 运行能力，Sandbox 是底层隔离执行机制，Workbench 是外部接入 Provider；导航与功能入口依据部署配置和 `/api/system/status` 能力声明动态开放或隔离，保持路由、表名与服务端权限边界不变。

## 管理端信息分层与渐进式披露规范

对管理端所有业务模块统一实施 Progressive Disclosure（渐进式披露）设计模式（**列表负责浏览与定位，详情负责理解与管理，编辑负责修改，调试负责验证**），划分四层信息结构（简单资源可按需裁剪层级）：

- **L1 · 资源列表（List）**：名称、简短描述、关键状态、必要字段，使用 `DataTable` 或轻量资源卡片；名称点击、整行点击、卡片点击均可作为详情入口。
- **L2 · 资源详情（Detail）**：完整描述、关联资源、版本、配置与生命周期操作，使用 `Sheet`（`FormDrawer`）或独立详情页面。
- **L3 · 高级配置（Configuration）**：Prompt、`SKILL.md`、工具 Schema、内部 ID、运行参数、技术配置，使用 `Tabs`、`Accordion`、`Collapsible`、`Form` 等原生组件按需展开，不默认全部展开。
- **L4 · 专业工作区（Workspace）**：Playground、流程设计器、运行监控、历史回放使用独立专业操作界面，不堆叠在资源列表中。

强制规则：
1. 资源列表仅承担浏览、搜索、筛选、定位和必要快捷操作，不承担完整详情展示职责。
2. 完整描述、内部 ID、Prompt、`SKILL.md`、工具 Schema、技术参数、关联资源和版本历史默认进入详情层。
3. 次要操作统一收纳至 `DropdownMenu`，危险操作使用 `AlertDialog` 确认，禁止无必要常驻多个操作按钮或嵌套资源卡片。
4. 优先复用 `shadcn-admin` 上游页面模式与 `shadcn` 原生组件（`Sheet` / `Tabs` / `Collapsible` / `Accordion` / `Dialog` / `DropdownMenu` / `AlertDialog` / `Tooltip`），不新增组件库；**减少默认展示的信息，而不是减少产品的能力**。

## 管理端页面设计契约（Page Design Contract）

业务页面进入开发前必须明确 7 项设计决策：**Page Purpose**（核心用户任务）、**Reference**（复用的上游页面或 Block）、**Visible Fields**（默认展示字段）、**Detail Fields**（收入详情/抽屉字段）、**Primary Action**（页面及行主操作）、**States**（Loading/Empty/Error/403 区分）、**Responsive**（窄屏优先保留信息）。

| 页面 | 默认展示字段 | 详情/抽屉字段 | 详情入口与主操作 |
|---|---|---|---|
| Users | 姓名、邮箱、角色、状态 | 内部 ID、具体权限 | 新增用户 / `···` 编辑权限（Dialog） |
| Executions | 工作流名称、状态、耗时、开始时间 | Run ID、拓扑、日志与事件 | 活跃进实时监控 / 终态进历史回放（L4） |
| Settings | 服务名称、业务状态 | 技术诊断详情、环境与引擎参数 | 刷新检测 / 按需展开诊断详情 |
| Models | 供应商名称、凭证与连通状态；模型名称、供应商、状态 | Endpoint、协议、环境变量引用、能力参数 | 添加供应商 / 管理（Dialog） / 连通测试 |
| Sandbox Models | 配置名称、供应商与模型、凭证状态 | 温度、Token 上限、端点、环境变量引用 | 新建模型配置 / 查看或编辑（Dialog） |
| Sandbox Agents | 头像、名称、一行简介、模型、状态 | Prompt、Skills、Tools、版本与生命周期 | 新建 Agent / 点击卡片进详情抽屉（Sheet） |
| Skills | 名称、一行简介 | `SKILL.md`、版本、内部 ID、资产来源 | 新建 Skill / 点击卡片进详情抽屉（Sheet + Tabs） |
| Connectors | 名称、一行简介、来源、工具数、连接状态 | 连接配置、内部 ID、工具列表与参数 Schema | 行点击或查看详情进抽屉（Sheet + Tabs） |
| Workflows | 流程名称、分类、状态 | 描述、版本、节点定义 | 新建流程 / 名称直达设计器（L4） + `···` |
| Applications | 应用名称、主 Agent、关联流程、发布状态 | 描述、多流程绑定、发布版本 | 新建应用 / 配置（Sheet） + `···` |
- Dashboard 是待办/发布流程/最近运行入口，不是运维 BI。仅真实快照、统计口径与时间；不伪造 ROI/成功率，发布流程导航填参不直接执行，最近运行按真实版本；超过分页上限的精确统计依赖服务端聚合。
- Studio 共享 DSL/React Flow/ELK 四模式，节点编辑/变量引用通过领域命令和 schema；回放不可写入、执行状态不可伪造。人审提交一次、待处理/错误/结果清晰；文件按 MIME 预览/下载、权限失败真实展示。

## 画布、变量与领域交互

- React Flow / ELK 复用内置 Controls、MiniMap、handles、selection 与 change API；稳定 nodeId、端口 branch ID/方向/类型；新增/连线/删除/复制/撤销/布局原子更新 DSL 与引用，删节点说明悬空引用影响；非法草稿可保存但不可发布。Design/Debug/Live/Replay 共享 Canvas，按模式授权。Debug Run Node/From Node/Mock Output 明确草稿版本、固定上游输出与副作用，mock 标识，不经授权重跑写操作。
- 指令输入复用 CodeMirror 6 自动补全与原子引用区间、Command/Popover 变量树；展示来源、类型、描述、可用性，template 与 refs 同步、预览脱敏。需要验证引用保存/刷新、字段删除、条件/循环和无效表达式。精确作用域见 [Core contracts](contracts/core-contracts.md)。
- 产物与人审：受控文件引用、真实 MIME/版本/定位、授权下载、失败处理，禁止渲染不可信 HTML 或外传文件；人审显示原因、责任人、上下文、输入、期限和允许动作；已处理/过期不能再提交，客户端禁止操纵 DBOS resume token。审批提交/Workflow 完成不等于业务批准。

## Chat 工作台（应用级边界）

官方 `assistant-ui` Primitives、ThreadList、Composer 与附件能力承担通用生命周期、消息列表、滚动与输入交互；由 `applications/chat/runtime/ChatRuntimeProvider.tsx` 统一提供唯一 Runtime，并通过 `StudioUserMessage`、`StudioAssistantMessage`（官方 `MessagePrimitive.Parts` 有序扩展）、`ApplicationWelcome`、`ComposerModelExtra` 与按 Run 打开的 `TabbedSideWorkspace` 接入。以 [ARCHITECTURE](ARCHITECTURE.md) 的实际入口为准；禁止复活双 Runtime、ComposerDock 或整体替换 `AssistantMessage`。
- 信息顺序：身份/真实状态 → 主 Agent 开场 → 协作过程（按调用和事件顺序）→ 最终结论 → 来源/附件/产物 → 时间、耗时与动作 → 最新有效回答追问。最终汇总不覆盖开场；保留非文本结构化结果。普通聊天没有拓扑标签。
- 协作默认平铺 Trace、连续工具合并为可展开摘要，成功组/Run 可折叠，错误/人审可见；并行成员按预先持久化计划顺序而非完成顺序。真实「正在思考」计时，自终态冻结；不刻意放慢实际执行，不用定时器伪造思考/进度。
- Run-scoped 拓扑：会话固定 files/runs 标签；topology:<runId> 动态可关，绑定锁定版本/快照；节点详情按 runId/nodeId/invocationId/attempt 定位。启动或新 Run 不强开面板、不覆盖正在看的历史标签。顶部唯一工作区开关；消息内具体资源直达对应标签。维护展开/缩放与回到历史位置；附件/产物预览单一工具栏。
- 消息引用：选择已完成助手正文的单一「引用追问」，跨消息/流式选区不触发；Esc 关闭，保留复制。引用进入 Composer，不自动发送，草稿按会话隔离；服务端校验归属、摘录与版本。来源使用服务端已核验 citation，行内角标只绑定真实索引，底部可展开列表；历史定位遵循来源自身 Run/版本及文件 locator，缺失显示真实错误。
- 追问仅最新一条已完成有效助手回复下方，不混入正文或历史导出；无模型、异步、最多 3 条，点击非执行建议填入输入框并聚焦，前缀匹配 Ghost Text、Tab 接受不发送、Esc 隐藏、IME 不拦截。执行类请求必须明确确认，非执行态默认不推荐执行；刷新从持久化事实恢复。官方模板是否已恢复全部上述交互需 E2E，不能由接入推断。
- Composer/消息操作区用紧凑图标与 Tooltip；正文滚动不被流式内容强拉，用户向上阅读时保留锚点；执行中的长任务与主 Agent 停止区分。时间真实、按明确本地时区一致展示。

## 动效

Productive motion：仅反馈真实状态或空间变化；优先官方 Motion Primitives 源码与现有组合，禁止自造已有动效或混入 Magic UI/Animate UI/Aceternity UI/Rive/3D 等重复框架；品牌动画轻量且停驻。组件选择加载 [motion-design](../.agents/skills/motion-design/SKILL.md) 与 [motion-animate](../.agents/skills/motion-animate/SKILL.md)；参数以 [motion.ts](../apps/frontend/src/lib/motion.ts) 和 [index.css](../apps/frontend/src/index.css) 可执行 token 为准。高频 delta 批处理，MotionValue 处理连续状态，避免逐帧布局属性；全局 reducedMotion=user + CSS 减少动效保留功能。真实活动可动、终态立即停，交互可中断。

## 响应式与验收

| 宽度 | 模式 |
|---|---|
| <768px | 单栏 Chat，Sheet 侧栏、Drawer 操作/详情、拓扑/产物独立全屏可返回 |
| 768–1023px | 单栏紧凑工作台 + 覆盖工作区，不挤双栏 |
| >=1024px | 可收起侧栏 + ResizablePanel 多栏工作区 |

同一业务代码和状态，使用 useViewportMode、Tailwind、官方 Sheet/Drawer；不复制移动页。移动端 100dvh、safe-area、输入字号 16px、visualViewport 键盘适配；不依赖 hover；管理表格优先列/堆叠，Studio 窄屏只读查看提示及节点摘要，桌面完整编辑。真实 iOS Safari/Android Chrome 检查键盘、安全区与触控。

Playwright 六视口 360x800、390x844、430x932、768x1024、1024x768、1440x900，浅/深色、零横向溢出、零控制台错误、焦点/键盘、长内容、空错态、连接恢复、展开/收起、双面板、Reduced Motion。实际读取截图：Product（入口与路径）、Design（排版与层级）、UX（反馈与交互）、UI QA（裁切/溢出/可达）。官方 demo / Storybook / 实际业务对照；E2E 通过不能替代目视与真机验证。详见 [QUALITY](QUALITY.md)。
