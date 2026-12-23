# 产品设计与交互验收

前端唯一现行视觉/交互规则，产品角色见 [PRODUCT](PRODUCT.md)，开源复用流程见 [DEVELOPMENT](DEVELOPMENT.md)。这里描述应满足的体验，不表示当前每一项已通过。

## 全站原则

Content First / Flat by Default / Progressive Disclosure：普通文本、工具活动与列表不默认套 Card；用对齐、缩进、字重与留白表示层级。用户气泡、代码块可用轻背景；输入框、审批表单、独立对象可用单一边框；Popover/Dialog/Drawer 使用官方浮动层。不重复嵌套预览标题/边框，不用颜色或装饰徽章替代真实语义。
- 语义 token（index.css / lib/motion.ts）；浅深色一致、清晰焦点、可访问名称、键盘导航、文本对比；图标动作有 Tooltip，不以 hover 作为唯一入口。
- 页面标题简洁，无解释性填充；Loading/Empty/Error/403 分离，后台刷新失败保留真实旧数据并提示过时；不展示内部 ID、异常堆栈、假成功、假指标。
- 管理端 AppShell、用户端 PortalShell 共用 UserAccountMenu（左下角、主题与按角色切换入口）；侧栏折叠居中、长标题截断、菜单可达；禁重复历史列表/顶部主题开关。
- 管理列表优先复用 DataTable、RHF/Zod、官方 Dialog/Sheet；DataTable 默认将筛选/排序/分页同步到 URL，服务端分页使用 `serverPagination`，移动端卡片行操作保证键盘可达与触控尺寸；流程按角色/状态操作，删除冲突显示 409 原因并引导归档；用户管理服务端确保最后 active admin 不被禁用。
- **Single Entry Point（同一领域资源唯一管理入口）**：Agent 管理（`/agents`）、模型管理（`/models`）等业务资源只保留一个产品入口；底层 Provider/Native 实现差异不映射为多套管理导航，历史入口仅保留重定向。
- **Resource-centric Design（以业务资源为中心）**：管理端导航按业务领域组织：工作台（Dashboard、待办中心）｜应用与构建（应用管理、流程中心）｜资源管理（Agent 管理、模型管理、Skills、Connectors、Playground）｜运行与治理（执行中心、用户与权限）｜系统设置（平台接入、通用设置）。
- **Capability-driven UI（能力驱动的用户界面）**：Native 是平台内置的正式 Agent 运行能力，Sandbox 是底层隔离执行机制，Workbench 是外部接入 Provider；导航与功能入口依据部署配置和 `/api/system/status` 能力声明动态开放或隐藏，保持路由、表名与服务端权限边界不变。资源来源、编辑权限及支持的操作由真实 Provider Capabilities 决定，不支持的功能不展示、不用模拟数据或无效操作占位；后端独立执行权限与能力校验，不依赖前端隐藏按钮实现安全控制。
- **Provider 三层边界**：Provider Integration（后端 Adapter 代码扩展，接入新平台需实现统一 Provider Contract）与 Provider Configuration（已注册 Provider 的运行配置/能力声明）和 Resource Management（统一业务资源管理）分离；不建设任意协议转换器、动态代码执行或可视化 Adapter 配置引擎，不强制混合运行或运行时热切换。

## Official-first UI 开发工作流

所有 UI 开发任务必须严格使用官方 [shadcn Skill](../.agents/skills/shadcn/SKILL.md) 与官方 CLI（固定 `shadcn@4.24.1`），按以下顺序执行：

1. 分析业务需求与交互模式，明确用户目标、状态与响应式要求。
2. 加载官方 Skill（`.agents/skills/shadcn`），不得自行编写替代版本。
3. 执行 `pnpm ui:info`（等价 `shadcn info --json`）获取项目框架、别名、已安装组件与主题上下文。
4. 检查项目已有实现，避免重复安装与重复开发。
5. 按 Application → Block → Pattern → Component 顺序检索上游实现（`pnpm --filter @studio/frontend ui:search` / `ui:view`）。
6. 使用 `ui:docs` / `ui:view` 核验真实源码、API 与依赖，禁止凭记忆猜测。
7. 使用 `ui:diff` / dry-run 检查变更，再执行官方 CLI 安装；禁止手写或自行改写 `components/ui/*`。
8. 通过业务 Adapter、Hook、Props、Composition 接入真实业务能力，业务组合放在 `features/` 或 `components/composite/`。
9. 进行真实浏览器视觉及交互验收，更新官方基准与 Playwright 视觉回归证据。
10. 通过 `pnpm lint:ui`、`pnpm check:all`、`pnpm test:visual`、`pnpm test:e2e` 后提交 PR。

**禁止行为**：手写或自行改写已有成熟上游实现的通用 UI 组件；通过截图模仿或重写官方组件/页面；重复封装已有组件、交互模式或动效原语；未经审批修改 `components/ui/upstream/*` 等受保护源码；为规避门禁把通用 UI 实现转移到业务目录；使用虚假业务数据完成生产页面验收。

**业务扩展边界**：允许编写业务页面组合、领域组件、业务 Adapter、Hook、数据映射、权限控制与平台特有交互。如果不存在满足需求的成熟上游实现，必须先提供检索证据、差异分析与最小扩展方案，经审批后在 `docs/design-system/registry-policy.json` 与 `docs/design-system/ui-component-manifest.json` 登记，方可新增通用 UI 实现。

**工程治理**：
- 官方工具链与 Registry 白名单：[registry-policy.json](design-system/registry-policy.json)；统一 `apps/frontend/components.json` 与固定 CLI 版本；UI 依赖须在 `allowedUiDependencies` 白名单内，禁止重叠 UI 框架。
- 组件来源清单与完整性：[ui-component-manifest.json](design-system/ui-component-manifest.json) 记录 `components/ui/*` 的 Registry 来源、CLI 版本、策略与 SHA-256；`components/ui/upstream/*` 继续由 [asset-registry.json](design-system/asset-registry.json) 的 `protectedUpstreamFiles` 保护。
- 自动化门禁：`pnpm lint:ui` 检查官方 Skill/CLI 锁定、`components.json`、Registry 白名单、依赖治理、组件清单完整性、受保护上游源码登记及重复/自研通用 UI 检测；`pnpm test:visual` 运行 Playwright 官方基准视觉回归；CI 在 E2E 阶段启用视觉基准。
- PR 证据：必须提供复用层级（Application / Block / Pattern / Component）、上游来源、锁定版本、安装命令、业务扩展范围及官方基准/视觉回归验收证据。
- 存量审计与整改：已删除重复自研的 `components/ui/command-dialog.tsx`，由 `components/composite/QuickSearchDialog.tsx` 复用官方 `CommandDialog` 组合承载；通过官方 CLI 恢复 Alert / AlertDialog / Avatar / Breadcrumb / Checkbox / Collapsible / Command / Dialog / Popover / ScrollArea / Sheet / Skeleton / Slider / Switch / Table / Tabs / Tooltip 等 17 个标准组件；`ApplicationsTable`、`AgentsStatusFilter` 改用官方 `ToggleGroup`，`MessageActionBar` 移动端 Drawer 改用官方 `Button`；剩余 3 个合法扩展（`badge` 语义变体、`sidebar` 应用壳适配、`resizable` 分栏适配）及存量 `EmptyState` 迁移债务均已在 `registry-policy.json` / `ui-component-manifest.json` 登记原因与退出条件，禁止新增未登记通用 UI 实现。完整审计记录见 [ui-audit.md](design-system/ui-audit.md)。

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
4. 优先复用 `shadcn-admin` 上游页面模式与 `shadcn` 原生组件（`Sheet` / `Tabs` / `Collapsible` / `Accordion` / `Dialog` / `DropdownMenu` / `AlertDialog` / `Tooltip`），不新增组件库；**减少默认展示的信息，而不是减少产品的能力**。新增或修改 UI 必须严格遵循官方 shadcn Skill（`.agents/skills/shadcn`）与官方 CLI：先执行 `shadcn info --json` 与 `shadcn docs <component>`，缺失组件通过 `shadcn add` 安装，禁止手写或改写 `components/ui/*`；组合规则强制执行 `FieldGroup` + `Field` 表单、`ToggleGroup` 选项组、`Empty` 空状态、`Chart` 图表、`flex gap-*` 间距、`Button` 图标 `data-icon`、`SelectGroup`/`DropdownMenuGroup` 分组。仅允许在 `index.css` 维护主题 token（如 `--warning`）以及在 `components/composite` 维护业务复合组件（`ErrorState`、`StatusBadge`、`FormDrawer` 等）；官方组件与上游保护文件的例外必须在本文档记录。
5. **Dashboard 完整应用级复用**：直接复用 `shadcn-admin` 官方 Dashboard 页面布局（Main + Tabs + 4 列 KPI + 7 栏图表/近期记录 + 响应式），仅替换为真实业务指标（总执行次数、成功率、可用 Agent、平均执行耗时、执行趋势、状态/流程分布、最近执行）；禁止按截图重新实现、禁止自研重复图表组件、禁止随机/虚假统计数据；Dashboard 是全局运行概览与待处理事项，执行中心负责详细执行记录与回放，不重复建设。
6. **In-context Testing（上下文内测试）**：流程测试属于流程构建调试能力，整合在流程设计器工具栏与 `StudioTestConsole`（Sheet/Resizable 侧栏）中完成输入、启动/取消、节点实时状态、协作过程、产物与错误查看；不设独立流程测试台导航或页面。测试必须复用真实 Workflow Engine、Agent Provider、ArtifactStore、Session 与执行事件协议，草稿测试标记 `studio_test`，不污染正式业务统计；测试记录可追溯。
7. **模型管理产品化**：按模型供应商组织资源，使用轻量 Accordion 列表（Logo、名称、启用开关、配置入口、展开后模型列表），API Key / Base URL / 接口协议 / 品牌 Logo 收纳至供应商配置 Sheet；Logo 支持内置品牌预设（DeepSeek / OpenAI / Anthropic / Google / Qwen）与公网 HTTPS 图片地址；模型完整参数通过详情 Sheet 查看；提供「模型列表」「默认模型」两个 Tab；明确区分启用状态、凭证配置状态与连接健康状态，支持真实连接测试与模型发现拉取并保留手动添加。

## 管理端层级导航（Hierarchical Navigation）

管理端所有模块统一复用 TanStack Router 文件式路由、`route-manifest.ts` 的 `parentId` 层级声明与 shadcn 原生 `Breadcrumb`，不新增导航框架或重复实现：

- **Breadcrumb**：由当前真实路由与清单 `parentId` 链路派生（分组 → 上级列表 → 当前详情）；上级路径必须是可点击的真实路由，当前页标记 `aria-current="page"`；禁止硬编码页面标题或伪造不可达的装饰性路径；窄屏隐藏分组前缀但保留可点击上级与当前页。
- **Back Navigation**：详情与子路由统一提供返回入口；存在站内历史时执行浏览器历史后退（恢复来源 URL 与滚动位置），直接访问/刷新且无历史时回退到 `parentId` 对应的真实上级路由，并透传列表查询状态。
- **Drill-down 详情形态**：简单资源详情使用 `Sheet`（`FormDrawer`）；复杂、长驻或需要深链的详情（流程设计器、实时执行监控、历史回放、设置子分区）使用独立嵌套路由，支持直接访问、刷新与浏览器前进/后退。
- **列表状态恢复**：列表筛选/搜索/排序/分页继续由 `DataTable` 同步到 URL；列表进入详情时透传当前 query，上级面包屑与无历史返回时同样透传；管理端路由开启 TanStack Router `scrollRestoration` 并按完整 URL（含查询参数）恢复滚动位置。
- **能力与权限一致**：层级导航受 `route-manifest` 的 `access` 与 `/api/system/status` 能力声明约束，不暴露未启用路由；Native 专属资源入口（模型管理、Skills、Connectors、Playground）在 External/Workbench 模式下隐藏，Agent 管理在 External 模式保留只读发现，后端同步校验能力与权限。
- **Dashboard 与流程测试导航**：管理端默认首页为 Dashboard（工作台分组）；流程测试不再作为独立导航项，从流程设计器工具栏进入；历史 `/workspace`、`/sandbox/agents`、`/sandbox/models` 仅重定向，不进入导航清单。

## 管理端页面设计契约（Page Design Contract）

业务页面进入开发前必须明确 7 项设计决策：**Page Purpose**（核心用户任务）、**Reference**（复用的上游页面或 Block）、**Visible Fields**（默认展示字段）、**Detail Fields**（收入详情/抽屉字段）、**Primary Action**（页面及行主操作）、**States**（Loading/Empty/Error/403 区分）、**Responsive**（窄屏优先保留信息）。

| 页面 | 默认展示字段 | 详情/抽屉字段 | 详情入口与主操作 | 详情形态与层级导航 |
|---|---|---|---|---|
| Users | 姓名、邮箱、角色、状态 | 内部 ID、具体权限 | 新增用户 / `···` 编辑权限（Dialog） | 简单详情 Dialog；面包屑：运行与治理 / 用户与权限 |
| Executions | 工作流名称、状态、耗时、开始时间 | Run ID、拓扑、日志与事件 | 活跃进实时监控 / 终态进历史回放（L4） | 独立路由 `/executions/:runId`、`/replay/:runId`；面包屑：运行与治理 / 执行中心 / 当前详情 |
| 通用设置（Settings） | 服务名称、连通性业务状态 | 技术诊断详情、环境与引擎参数 | 刷新检测 / 按需展开诊断详情 | 嵌套子路由 `/settings`；面包屑：系统设置 / 通用设置 |
| 平台接入（Settings Runtime） | 当前 Provider 接入模式、能力边界与运行信息 | Provider 能力声明、部署边界说明 | 刷新检测 | 嵌套子路由 `/settings/runtime`；面包屑：系统设置 / 平台接入 |
| Dashboard | 最近30天总执行次数、成功率、可用 Agent、平均耗时、执行趋势、最近执行（Analytics：趋势、状态/流程分布、实时运行态势） | 详细执行记录进入执行中心，不在首页堆叠 | 刷新 / 打开流程（进入设计器） | 复用 shadcn-admin 官方 Dashboard 布局；面包屑：工作台 / Dashboard |
| Models | 供应商 Logo/名称/协议/模型数/启用/凭证/健康状态；展开后模型名称、modelId、能力摘要、默认与资产标识 | 供应商配置（API Key、Base URL、协议、服务端密钥引用）；模型完整参数（上下文、能力、默认参数、来源） | 添加供应商 / 添加模型 / 启停 Switch / 配置 Sheet / 连通测试 / 拉取模型 / 设为默认 | 供应商配置 Sheet + 模型详情 Sheet；模型列表与默认模型双 Tab；面包屑：资源管理 / 模型管理 |
| Agent 管理 | 头像、名称、一行简介、来源、模型、状态；Native 区块可编辑，外部接入区块只读 | Prompt、Skills、Tools、版本与生命周期 | 新建 Agent（仅 Native）/ 点击卡片进详情抽屉（Sheet） | 简单详情 Sheet；统一入口 `/agents`；面包屑：资源管理 / Agent 管理 |
| Skills | 名称、一行简介 | `SKILL.md`、版本、内部 ID、资产来源 | 新建 Skill / 点击卡片进详情抽屉（Sheet + Tabs） | 简单详情 Sheet；面包屑：资源管理 / Skills |
| Connectors | 名称、一行简介、来源、工具数、连接状态 | 连接配置、内部 ID、工具列表与参数 Schema | 行点击或查看详情进抽屉（Sheet + Tabs） | 简单详情 Sheet；面包屑：资源管理 / Connectors |
| Workflows | 流程名称、分类、状态 | 描述、版本、节点定义；测试运行在流程设计器内完成 | 新建流程 / 名称直达设计器（L4） + `···` | 复杂详情独立路由 `/studio/:workflowId`（含测试侧栏 `StudioTestConsole`）；面包屑：应用与构建 / 流程中心 / 流程设计器 |
| Playground | 调试会话与 Agent 选择 | 执行过程、工具轨迹与结果 | 选择 Agent 调试 | L4 专业工作区 `/sandbox/playground`；面包屑：资源管理 / Playground |
| Applications | 应用名称、主 Agent、关联流程、发布状态 | 描述、多流程绑定、发布版本 | 新建应用 / 配置（Sheet） + `···` | 简单详情 Sheet；面包屑：应用与构建 / 应用管理 |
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
