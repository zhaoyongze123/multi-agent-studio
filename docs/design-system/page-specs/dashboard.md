# Dashboard / 概览首页：逐元素产品与交互契约

关联 Issue #5。以 PR #4 的 L1–L4 组件为基础。本页是工作任务入口，不是可配置运维仪表盘；不改其他页面设计。当前为隔离工作空间验证，未实现正式租户/资源授权，不使用“我的待办”或用户专属指标。

## 1. 调研证据与设计决策

以下均为公开官方文档调研（2026-12-17），未登录实测竞品、未开展真实用户研究。
| 资料 | 实际机制 | 采用 / 不采用 |
|---|---|---|
| [Linear My Issues](https://linear.app/docs/my-issues) / [Inbox](https://linear.app/docs/inbox) | 按重要工作组织视图、待关注通知与已完成工作分离 | 待人工优先；目前无 SLA、负责人、优先级契约，不伪造排序权重或个人待办 |
| [Linear Team Home](https://linear.app/docs/default-team-pages) | 常用目的地与固定资源快捷访问 | 用真实流程中心、待办、执行中心；暂不做收藏、用户自定义首页 |
| [n8n All Executions](https://docs.n8n.io/workflows/executions/all-executions/) | 流程/状态/时间筛选，独立执行详情及显式重试选择 | 首页显示流程名、状态、时间和详情入口；筛选和重跑放专页，本页不直接重试或触发写操作 |
| [Sim Workflows](https://docs.sim.ai/workflows) / [Getting started](https://docs.sim.ai/getting-started) | 区分草稿测试与部署、运行 | 只展示有效发布版本，跳转 Workspace 填参，不一键执行 |
| [Langfuse Metrics](https://langfuse.com/docs/metrics/overview) | 指标基于实际观测数据与明确维度 | 明确统计单位、窗口与快照；没有质量评估/成本数据，不显示成功率、Token、ROI、趋势图 |
| [GOV.UK Task list](https://design-system.service.gov.uk/components/task-list/) / [Tag](https://design-system.service.gov.uk/components/tag/) | 标题、任务入口、状态语义分离 | 状态不做可点击控件；显式操作，状态不只依赖颜色 |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) / [Status messages](https://www.w3.org/WAI/WCAG21/Understanding/status-messages) | 键盘焦点、操作目标、文本对比及状态可感知 | 原生链接/按钮，焦点可见、28px 以上目标、状态文本、减少动效；合规仍需实测，不声称已认证 |

## 2. 用户任务与信息架构（L6）
业务用户：找到已发布流程并提交任务；运行管理人员：识别等待、失败、进行中的任务，进入真实执行上下文；设计人员：无可运行流程时进入流程中心。首页只读；任何审批、重试、取消、发布在专页完成。不得默认同意，不得将技术完成表述成业务审批通过。

阅读/Tab 顺序：PageHeader → 数据时效 → 3 项概况 → 最早待人工 → 已发布业务流程 → 最近执行。宽窗口待人工与流程并列，窄窗口按该顺序单列；不增加独立全屏容器、不改变全局导航。一级标题沿用“概览首页”。没有欢迎语、用户名猜测、重复导航卡片和技术架构展示。

## 3. 逐元素设计字典（L5–L1）
| 元素/标识 | 数据与显示 | 操作、条件、状态与取舍 |
|---|---|---|
| 标题 | 概览首页，h1 | 非按钮，复用 ContentLayout/PageHeader；不加说明性副标题 |
| 刷新 | 刷新图标+文字 | GET 快照；请求中 disabled、图标旋转且尊重 reduced-motion；成功更新 asOf，失败保留最后一次成功数据；不触发任何 Agent |
| 主操作 | 发起任务 | Link → /workspace；已知发布数为零则“前往流程中心”→ /workflows；未知/加载允许导航，不能直接创建 Run |
| 数据范围 | 当前工作空间 · 本地时间 | 静态说明，不声称个人权限；时间格式使用浏览器本地时区 |
| 更新时间 | asOf 绝对年月日时分，语义 time | 无数据不显示；手动/自动获取成功时更新；失败时不伪造时间 |
| 时效状态 | 正在更新 / 更新失败 / 每15秒自动更新 | aria status，仅提示状态；后台 tab 停止轮询，恢复可刷新；错误不把旧数置零 |
| 待人工处理 | 全量 pending human_tasks 数量 | 非点击指标；有待办使用 warning token；单位是任务而非 Run |
| 未结束执行 | 全量 pending/running/waiting_human Run 数量 | 非点击；明确含待人工，和待办计数单位不同、不可求和 |
| 近24小时失败 | 当前 failed 且 startedAt >= asOf-24h | 非点击；非历史失败事件次数、非成功率；>0 使用 destructive token |
| 需要人工关注标题/计数 | 全量待办数 | 标题 h2，数量非按钮；按等待最久展示最多5项 |
| 待办中心 | 文字+箭头 | Link /inbox；不是“全部待办”承诺（现有中心分页能力有限） |
| 待办行节点名称 | nodeLabel，缺失显示人工介入 | 正文主标题，可换行，非按钮 |
| 待办行流程名 | 该 Run 不可变发布版本名称 | 次级，非技术 ID；版本异常显示未命名流程 |
| 待办行创建时间 | createdAt，本地绝对时间 | 次级，time 元素；不伪造 SLA |
| 待办行查看执行 | 明确文本按钮 | /executions/:runId；只导航，用户在执行详情选择相应节点后处理；不默认同意，不使用 nodeId 跨 Run 匹配 |
| 待办列表尾注 | 展示数 / 全量待处理数 | 说明最早优先；不把5项当总数 |
| 待办空态 | 暂无待人工处理的任务 | 仅 API 成功且无待办；中性成功图标，不显示假任务 |
| 已发布业务流程标题/数量 | 有有效发布快照且状态 published 的全量计数 | h2 + 数量；草稿不展示 |
| 流程中心 | 文字+箭头 | Link /workflows；管理入口，不重复实现管理 |
| 流程行名称/描述 | published DSL 的 meta.name / description | 名称主信息，描述为空不占位；长文本换行；不读取草稿名称/内容 |
| 流程行版本 | 真实 versionNumber | vN 文本，非可编辑，不假设最新草稿生效 |
| 流程行发起任务 | Play+文字 | /workspace?workflowId=编码后的ID；只导航填参，发布切换/权限由目标页验证 |
| 流程列表尾注 | 最近发布的 N 项 / 全量 | 最多6项，按版本发布时间倒序，同时间按 ID 稳定排序 |
| 流程空态 | 暂无可发起的业务流程 | 指引创建并发布，次级链接前往流程中心；不自动建立流程 |
| 最近执行标题 | 最近执行 | h2，最多6条，不声称全量 |
| 执行中心 | 文字+箭头 | Link /executions；完整记录在专页 |
| 运行行流程名 | 实际执行版本 meta.name | 主标题；不显示 Run ID、事件数或内部枚举；名称不作为身份键 |
| 运行行版本 | 版本号 / 版本未知 | 次级，缺失不可伪造 |
| 运行行开始时间 | startedAt 本地绝对时间 | time 元素，区分多次同名执行 |
| 运行行状态 | StatusBadge；pending 显示等待执行，completed 显示执行完成，未知显示未知状态 | 文本+图标+语义色；不只靠颜色，不是按钮；禁止把完成等同审批通过 |
| 运行行查看详情 | 文字+箭头 | /executions/:runId；保留真实执行身份，链接可用键盘访问 |
| 最近执行尾注 | 最近 N 次，完成语义提示 | 按 startedAt 倒序、同时间按ID；不计算成功率 |
| 执行空态 | 还没有执行记录 | API 成功才显示；有发布流程时提供协作工作台入口，无流程时避免无效主操作 |
| 初次加载 | Skeleton 布局占位 | role=status，屏幕阅读器可知；不展示假 0；主导航保持可用 |
| 初次错误 | 无法加载首页 | 复用 ErrorState，用户友好错误，不透出 HTTP body/堆栈；重试 |
| 后台刷新失败 | 旧数据+过时提示 | 保留旧 asOf 和所有已显示数据；重试/下一次轮询恢复 |
| 行 hover/focus | 仅真实按钮/链接可互动 | 复用 Button focus-visible；图标 aria-hidden；无嵌套链接、无行级点击陷阱 |

## 4. 数据与实现边界（L4–L1）
单一 GET /api/dashboard，由 DashboardService 提供 7 次有界/聚合查询（同一个 PostgreSQL read-only repeatable-read transaction），Zod 共享契约；返回精简读模型，不返回完整 DSL、输入、输出、prompt、会话或凭证。精确计数不受现有列表50条限制。不得对真实生产客户暴露未授权工作空间聚合；正式对象 ACL 前此新增端点在 NODE_ENV=production 明确拒绝。现有其他接口安全缺口不属于此次修复。

React Query 管理15秒刷新/10秒 stale time，失败保留缓存，初次失败不作空态。复用 ContentLayout、PageHeader、StatusBadge、ErrorState、EmptyState、Button、Card、Skeleton、Lucide 和已有语义 token。DashboardOverview 是页面专属组合而非新通用组件。使用原生列表、dl、time；不增加图表库，不增加依赖。工作流中心/执行中心/待办中心仅作链接目标，不更改其业务行为；全局侧栏待办 badge 仍受旧50条列表限制，需后续统一，不将两数冒充相同口径。

## 5. 验收与证据
- 真实 PG 集成：读模型全量计数、最早待办、当前发布版本名称、最近运行、无敏感正文；超过50条时计数和待办可见性须正确。
- 浏览器真实 API：页面加载、准确显示接口数据、已发布入口可导航，保留既有客户链路。
- 可重复 UI fixture：正常、零数据、首次错误、恢复、刷新失败保留数据、键盘 focus、窄桌面、暗色、减少动效；fixture 不能替代真实 PG。
- 视图截图：1440×900、900×800 桌面、暗色与加载/错误，核查文本、换行、焦点、不误用颜色。固定全局 sidebar 的小屏适配不在首页专项范围，不能宣称移动端成熟。
- 人工审查：每一元素与上表一一对应；独立体验目标为识别待办→查看执行（1次导航），找到发布流程→进入任务填写（1次导航），错误→重试（1次）；未实测不报真实用户完成时间/满意度或 WCAG 合规。
- 以 Issue/PR 的实际 CI、浏览器截图和审查证据为准；完整生产权限及移动端待后续专项。不得通过改测试断言掩盖原有失败。
