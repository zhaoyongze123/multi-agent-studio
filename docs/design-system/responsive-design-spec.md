# 响应式设计与移动端交互规范（Responsive Design & Mobile-First Interaction Spec）

> 本规范横切六层设计系统（L1–L6），定义 Multi-Agent Studio 在桌面端、平板端与移动端的独立交互模式、复用资产边界、P0–P3 优先级范围与 6 视口自动化验收门禁。

## 1. 核心原则

1. **同一套代码与业务模型，独立的响应式交互模式**：禁止维护第二套独立移动端页面、禁止复制业务状态或事件适配逻辑；也不得仅把桌面多栏界面等比缩小。前端依据屏幕尺寸切换交互范式：桌面端为多栏工作区，移动端为单栏沉浸式对话与按需全屏视图。
2. **严格遵守上游复用与源码保护**：移动端交互一律复用成熟开源方案（Tailwind CSS 响应式断点、`shadcn/ui Sidebar` / `Sheet` / 官方 `Drawer (vaul)`、`shadcn/ui AI Elements`、`Motion`、`Playwright`），新增上游文件 `apps/frontend/src/components/ui/upstream/drawer.tsx` 纳入 `asset-registry.json` SHA-256 保护。
3. **不牺牲移动端首屏沉浸感与可触达性**：
   - 使用 `100dvh`（`h-dvh`）与 `viewport-fit=cover` + `env(safe-area-inset-*)`（`.pt-safe` / `.pb-safe`）适配移动浏览器动态工具栏与刘海/手势条。
   - 输入框字号在 `< sm` 保持 `16px`（`text-base sm:text-sm`），避免 iOS Safari 聚焦自动缩放。
   - 触控核心按钮在移动端保持舒适点击热区，消息操作不依赖 Hover 才出现。
   - 移动端不得在后台工作流启动时自动劫持并弹出全屏工作区遮挡对话流，用户可通过「实时拓扑」或顶部工作区按钮主动进入，并通过醒目「返回」按钮回到对话。

## 2. 断点体系与视口状态归属

统一由 `apps/frontend/src/hooks/useViewportMode.ts` 提供视口模式判定与软键盘偏移计算，禁止业务组件散落硬编码不同像素阈值：

| 模式 | 宽度区间 | 典型设备 | 布局范式 |
|---|---|---|---|
| `mobile` | `< 768px`（Tailwind `< md`） | 360×800 / 390×844 / 430×932 手机 | 单栏沉浸式对话 + Sheet 侧边抽屉 + 全屏独立工作区 + 底部 Drawer 操作面板 |
| `tablet` | `768px – 1023px`（Tailwind `md`） | 768×1024 平板竖屏 | 紧凑侧栏 + 单栏对话 + 全屏独立工作区 / 底部 Drawer 检查器 |
| `desktop` | `>= 1024px`（Tailwind `lg+`） | 1024×768 平板横屏 / 1440×900 桌面 | 多栏工作区（常驻可收起 Sidebar + `ResizablePanelGroup` 左右分栏） |

## 3. 桌面端 vs 移动端交互映射（强制）

| 功能域 | 桌面端（`>= 1024px`） | 移动端（`< 768px`） | 复用组件 / 技术方案 |
|---|---|---|---|
| 会话侧边栏 | 常驻可收起 Sidebar | `Sheet` 侧边抽屉（点击导航/新建会话自动关闭） | `shadcn/ui Sidebar` + `Sheet` |
| 聊天主区 | 多栏工作区（主区 + 可选侧栏） | `100dvh` 全屏单栏沉浸式对话 | Tailwind 响应式 + `assistant-ui` |
| Agent 协作过程 | 平铺 Trace（可展开子节点） | 紧凑 Trace（允许换行、增大点击热区、零溢出） | `upstream/trace.tsx` + `RunActivityTimeline` |
| 实时流程图 | 右侧 `ResizablePanel` 工作区 | 全屏独立视图（`fixed inset-0 h-dvh` + 顶部「返回」） | `ConversationWorkspace` + `TabbedSideWorkspace` |
| 附件 / 产物预览 | 右侧工作区 Tab 面板 | 全屏独立预览视图（`fullscreen-doc` 排版） | `TabbedSideWorkspace` + `FilePreviewRenderer` |
| 底部输入框 | 底部固定 Composer | `visualViewport` 软键盘自适应 + 安全区 + `16px` 防缩放 | `ComposerDock` + `useVisualViewportKeyboardOffset` |
| 消息操作 | Hover 显示 + `Popover` 菜单 | 触控常显 + 官方底部 `Drawer` 操作面板 | `MessageActionBar` + `upstream/drawer.tsx` |
| 管理端表格 | 完整多列 `<Table>` | 优先列移动端堆叠卡片视图（`< md`） | `DataTable`（TanStack Table 同一数据源） |
| Studio 编排画布 | 完整三栏编辑（节点库/画布/配置） | 优先查看与运行监控（只读提示条 + 全幅画布 + 底部 `Drawer` 节点摘要） | `StudioPage` + `WorkflowCanvas` + `upstream/drawer.tsx` |

## 4. 优先级分层范围（P0–P3）

- **P0 · 用户门户对话（最高优先级）**：应用广场、会话侧边抽屉、单栏沉浸式聊天、紧凑 Subagent Trace、全屏独立拓扑/附件预览与返回、软键盘自适应输入框、消息底部 `Drawer` 操作面板。
- **P1 · 运行监控与人工审批**：`LiveExecutionPage`、`ReplayPage`、`InboxPage` 在 `< lg` 视口切换为可换行状态摘要 + 「拓扑 / 执行轨迹」标签切换 + 点击节点弹出官方底部 `Drawer`（完整承载 `ExecutionInspector` 与人工审核表单）。
- **P2 · 管理端基础可用性**：`DataTable` 在 `< md` 自动渲染优先列卡片视图，`ContentLayout` 与 `Header` 紧凑化留白与安全截断面包屑，覆盖用户、执行历史、工作流与应用列表。
- **P3 · Studio 编排画布**：`< lg` 自动进入只读查看/巡检模式并显示提示条，保留完整画布缩放/平移与节点配置只读摘要 `Drawer`；完整编排编辑保持在 `>= lg` 桌面视口。

## 5. 6 视口自动化验收矩阵（Playwright 强制门禁）

任何影响布局、导航、Chat、表格、执行监控或 Studio 的前端变更，必须覆盖以下 6 档视口并保证零横向溢出（`scrollWidth <= innerWidth`）与零控制台错误（自动化测试位于 `tests/e2e/responsive-matrix.spec.ts`）：

| 视口尺寸 | 验收场景 | 核心检查项 |
|---|---|---|
| `360 × 800` | 小屏 Android | 零横向溢出、紧凑头部不挤压、Sheet 侧栏可开关、消息底部 Drawer 可展开、管理端 DataTable 切换卡片视图 |
| `390 × 844` | 常规 iPhone | 单栏沉浸对话、紧凑 Trace 展开不溢出、点击拓扑进入全屏独立视图并支持「返回」、执行监控 Tab 与 Studio 只读横幅 |
| `430 × 932` | 大屏手机 | 长文本/Markdown/引用条排版舒适、底部 Composer 触控热区完整、Light & Dark 主题无溢出 |
| `768 × 1024` | 平板竖屏 | 对话主区与全屏/覆盖工作区协调、无双栏挤压、执行监控标签视图可用 |
| `1024 × 768` | 平板横屏 / 小屏桌面 | 恢复桌面多栏工作区、侧栏可收起、Dark 模式无横向溢出 |
| `1440 × 900` | 标准桌面端 | 完整多栏对话工作区、管理端完整 `<Table>`、Studio 三栏完整编辑不受移动端改造回归 |

## 6. 物理真机验证清单（无法由无头浏览器完全替代）

Playwright 负责视口布局、交互路径、无溢出与主题回归；以下物理硬件体验需在真实 iOS Safari 与 Android Chrome 上抽检确认：

1. **真实软键盘弹起行为**：验证 `visualViewport` 高度变化时底部 `ComposerDock` 紧贴键盘上方，不出现底部白边或被键盘遮挡。
2. **安全区与全面屏手势**：验证 iOS Home Indicator、刘海屏及 Android 手势导航条下 `.pt-safe` / `.pb-safe` 留白正确。
3. **真指触控与滚动锚定**：验证单手拇指热区、vaul `Drawer` 下拉手势回弹以及流式输出期间手动上滑查看历史消息不被强制拉回底部。
