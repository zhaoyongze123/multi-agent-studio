# 交互设计模式目录（Motion Primitives Pattern Catalog）

本目录将上游 `ibelick/motion-primitives`（`commit 120f64f6ca`，MIT）全部 **33 个核心组件**抽象为与具体业务解耦的**交互设计模式卡片（Pattern Card）**。

> **关键源码审计结论**：上游 33 个组件中，没有任何组件在内部单独调用 `useReducedMotion()`。本项目已为持续循环原语 `TextShimmer` 与 `BorderTrail` 补齐显式 `useReducedMotion()` 静态降级；其余组件运行在全局 `<MotionConfig reducedMotion="user">`（`apps/frontend/src/App.tsx`）保护下。
>
> **运行时高层模式优先**：涉及 Tab 切换、折叠详情、运行状态+计时组合时，优先直接复用 `apps/frontend/src/components/patterns/`（`AnimatedTabTrigger` / `AnimatedSegmentedTabs`、`ExpandableSection`、`ProcessingStatusLine`），而非每次重新拼装底层原语。

## 采纳状态说明

- **已采纳 / 推荐（12 个）**：已完成 MIT 源码适配并落地于 `apps/frontend/src/components/ui/upstream/motion-primitives/`，配备 Storybook 交互示例，可直接复用。
- **候选（8 个）**：符合生产力型企业工作台定位，但当前尚无业务强需求；仅在明确需要时按复用审查流程引入，**禁止预先搬运源码**。
- **限制使用（13 个）**：属于强表现型、指针跟随、3D 倾斜或营销展示类效果；**严禁用于高密度管理页、审批列表、聊天消息流**，仅限特定产品入口/展示页经审查后使用。

---

## 一、已采纳模式（Adopted · `MP-001` – `MP-012`）

### MP-001 · Shared Element Transition — `AnimatedBackground` / `AnimatedBackgroundIndicator`
- **分类**：Shared Element Transition（共享元素空间连续性） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：多个同级选项（Tabs、模式切换、导航项）切换时，选中背景突变跳跃，缺乏空间连续性。
- **交互行为与实现原理**：通过 `AnimatePresence` + `motion.div` 的 `layoutId`（项目适配版增加独立的 `AnimatedBackgroundIndicator`，支持直接嵌入现有受控按钮，无需克隆子节点），使选中态背景在同组目标间连续滑动。
- **适用场景**：导航菜单、工作区 Tabs、分段模式切换、单选列表选中态。
- **不适用场景**：独立操作按钮、非同级/跨区域元素、需要多选的交互。
- **官方文档与源码来源**：[Animated Background](https://motion-primitives.com/docs/animated-background) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/animated-background.tsx`（上游 `ibelick/motion-primitives@120f64f6ca`）
- **推荐参数与配置**：`transition={MOTION_TRANSITION.layout}`（`bounce: 0.08, duration: 0.22`）；每个独立分组传入唯一 `layoutGroupId`。
- **性能与无障碍约束**：仅触发单元素 FLIP 几何变换，不引发整页重排；快速连点可随时中断转向；键盘 `Tab`/`Enter` 切换正常。
- **与现有组件体系兼容**：与 shadcn `Tabs`、自定义按钮组及 `PortalShell` 兼容；选中态与 Hover 态色值需语义区分。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-001`)

### MP-002 · Morphing Transition (Full View) — `MorphingDialog`
- **分类**：Morphing Transition（形态展开过渡） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：点击小卡片或产物缩略条目打开全屏/大尺寸预览时，传统居中弹窗突兀弹出，丢失视觉来源锚点。
- **交互行为与实现原理**：通过共享 `layoutId` 串联 `MorphingDialogTrigger` 与 `MorphingDialogContent`（以及内部 `Title` / `Subtitle` / `Image`），在 `MotionConfig` + `AnimatePresence mode="sync"` 下完成原位形态展开，支持点击遮罩与 `Escape` 关闭。
- **适用场景**：产物全屏预览、模板卡片详情展开、图片/报告放大查看。
- **不适用场景**：常规确认弹窗、表单提交弹窗（此类继续使用 `shadcn/ui Dialog`）。
- **官方文档与源码来源**：[Morphing Dialog](https://motion-primitives.com/docs/morphing-dialog) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/morphing-dialog.tsx`
- **推荐参数与配置**：`transition={MOTION_TRANSITION.morph}`（`stiffness: 320, damping: 30, mass: 0.9`）；长正文描述可设 `disableLayoutAnimation` 避免文字拉伸变形。
- **性能与无障碍约束**：必须保证遮罩点击与 `Escape` 键即时关闭；关闭后恢复触发点可读性；大段文本避免参与 `layoutId` 缩放。
- **与现有组件体系兼容**：内部自持弹窗态与滚动锁，**不嵌套**在 Radix `Dialog` 内部。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-002`)

### MP-003 · Morphing Transition (Inline Popover) — `MorphingPopover`
- **分类**：Morphing Transition（原地浮层变形） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：轻量速览浮层（如来源引用详情、节点快捷操作）弹出时与触发芯片割裂。
- **交互行为与实现原理**：`MorphingPopoverTrigger` 与 `MorphingPopoverContent` 共享 `layoutId`，结合 `useClickOutside` 与 `Escape` 监听实现触发器到浮层的平滑变形。
- **适用场景**：来源引用芯片速览、轻量快捷面板、紧凑工具栏扩展。
- **不适用场景**：复杂表单、需要防遮挡碰撞定位的常规下拉菜单（此类继续使用 Radix `Popover` / `DropdownMenu`）。
- **官方文档与源码来源**：[Morphing Popover](https://motion-primitives.com/docs/morphing-popover) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/morphing-popover.tsx`
- **推荐参数与配置**：`transition={MOTION_TRANSITION.morph}`；受控模式传入 `open` + `onOpenChange`。
- **性能与无障碍约束**：支持 `Escape` 关闭与点击外部收起；避免在高频滚动列表内部大量挂载。
- **与现有组件体系兼容**：与 `ResourceReferenceChip` 及紧凑按钮兼容；需注意容器 `overflow` 不应裁剪展开浮层。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-003`)

### MP-004 · Progressive Disclosure — `Disclosure`
- **分类**：Progressive Disclosure（渐进披露） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：展开/收起辅助信息（工具调用参数、思考摘要、运行日志）时高度突变，导致上下文视觉丢失。
- **交互行为与实现原理**：基于 `AnimatePresence initial={false}` 驱动 `DisclosureContent` 显隐，支持受控/非受控状态及自定义 `variants`。
- **适用场景**：`ToolCallCard` 详情折叠、思考过程摘要展开、侧边栏高级配置折叠。
- **不适用场景**：多组互斥手风琴（可评估候选 `Accordion` `MP-013`）或需保持 DOM 常驻的复杂编辑器。
- **官方文档与源码来源**：[Disclosure](https://motion-primitives.com/docs/disclosure) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/disclosure.tsx`
- **推荐参数与配置**：`transition={MOTION_TRANSITION.disclosure}`（`0.2s standard`）；建议内部仅做 `opacity + scaleY/y` 或轻量高度过渡，避免超长列表卡顿。
- **性能与无障碍约束**：Trigger 需保留 `aria-expanded`；快速连续点击折叠应立即反转。
- **与现有组件体系兼容**：与 `shadcn/ui Button`、`ToolActivityGroup` 完美兼容。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-004`)

### MP-005 · Coordinated Content Transition — `TransitionPanel`
- **分类**：Coordinated Content Transition（内容区协调切换） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：Tab 面板或向导步骤切换时旧内容直接消失、新内容生硬闪现。
- **交互行为与实现原理**：接收 `activeKey`（或索引）与 `variants`，通过 `AnimatePresence initial={false} mode="popLayout"` 协调退出与进入过渡。
- **适用场景**：`TabbedSideWorkspace` 面板切换、多步骤表单向导、详情抽屉视图切换。
- **不适用场景**：包含重型实例（如 React Flow 画布、CodeMirror 编辑器）且不能卸载重建的面板（重型实例应保持挂载并用 CSS 显隐）。
- **官方文档与源码来源**：[Transition Panel](https://motion-primitives.com/docs/transition-panel) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/transition-panel.tsx`
- **推荐参数与配置**：`transition={MOTION_TRANSITION.normal}`，配合 `MOTION_VARIANTS.fadeSlideX` 或轻度 `y: 4` 位移。
- **性能与无障碍约束**：使用 `popLayout` 避免切换瞬间容器高度塌陷；切换后不抢夺焦点。
- **与现有组件体系兼容**：常与 `AnimatedBackgroundIndicator` (`MP-001`) 组合形成完整的 Tab 指示器 + 内容区联动。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-005`)

### MP-006 · Staggered Entrance — `AnimatedGroup`
- **分类**：Staggered Entrance（错峰入场） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：空态欢迎页建议卡或结构化结果卡片整块同时弹出显得机械。
- **交互行为与实现原理**：父容器配置 `staggerChildren`，自动为子元素注入 `variants`（支持 `fade` / `slide` / `scale` / `blur-slide` 等预设）。
- **适用场景**：空会话欢迎页推荐提示卡（不超过 6 个）、首页能力入口卡、少量结构化步骤卡首次展示。
- **不适用场景**：长列表、表格行、实时追加的对话消息或日志条目（会造成视觉延迟与滚动卡顿）。
- **官方文档与源码来源**：[Animated Group](https://motion-primitives.com/docs/animated-group) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/animated-group.tsx`
- **推荐参数与配置**：`staggerChildren={MOTION_STAGGER.normal}`（`0.05s`），`preset="blur-slide"` 或 `"slide"`。
- **性能与无障碍约束**：子项数量 ≤ 6；禁止在每次流式 chunk 到达时重新触发。
- **与现有组件体系兼容**：可直接包裹 `shadcn/ui Card` 或提示词按钮。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-006`)

### MP-007 · Text Reveal — `TextEffect`
- **分类**：Text Reveal（语义文本入场） · **状态**：**已采纳 / 推荐（限欢迎/空态）**
- **解决的用户体验问题**：空会话欢迎标题或产品引导语需要更有层次的首屏呈现。
- **交互行为与实现原理**：将文本按 `word` / `char` / `line` 拆分，配合 `AnimatePresence mode="popLayout"` 和错峰 `variants` 执行入场。
- **适用场景**：空会话欢迎页标题与副标题（`per="line"` 或 `per="word"`）。
- **不适用场景**：**严禁用于 AI 流式回复正文**（正文由 `Streamdown` 负责）、高密度列表文本、频繁更新的状态标签。
- **官方文档与源码来源**：[Text Effect](https://motion-primitives.com/docs/text-effect) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/text-effect.tsx`
- **推荐参数与配置**：中文长句推荐 `per="line"` + `preset="fade-in-blur"`，避免 `per="char"` 拆分过多 DOM 节点。
- **性能与无障碍约束**：长文本按 `char` 拆分会生成大量 `<span>`，影响性能与屏幕阅读器，中文场景优先 `per="line"`。
- **与现有组件体系兼容**：不能包裹在 `Streamdown` 内部。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-007`)

### MP-008 · Indeterminate Progress — `TextShimmer`
- **分类**：Indeterminate Progress（不确定态流光提示） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：Agent 思考中、工具调用中或等待首包响应时，静态文字无法传达“正在持续推进”。
- **交互行为与实现原理**：`React.memo` 封装的流光文本组件，通过线性渐变背景位移（`backgroundPosition`）提示活跃执行状态。
- **适用场景**：主 Agent 思考态（“正在分析业务数据…”）、流式工具调用中提示。
- **不适用场景**：**终态（已完成/失败/取消）必须立即移除**；禁止用于普通静态标题或装饰性文本。
- **官方文档与源码来源**：[Text Shimmer](https://motion-primitives.com/docs/text-shimmer) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/text-shimmer.tsx`
- **推荐参数与配置**：`duration={1.8}`–`2.2`（克制节奏），色值严格映射语义 Token（禁止硬编码颜色）。
- **性能与无障碍约束**：仅在 `isStreaming` / `running` 时渲染；`reducedMotion` 下退化为静态高对比文本。
- **与现有组件体系兼容**：常与 `TextMorph` (`MP-009`) 和 `SlidingNumber` (`MP-010`) 组合使用。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-008`)

### MP-009 · Semantic State Transition — `TextMorph`
- **分类**：Semantic State Transition（语义状态文本变形） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：运行阶段文本切换（`正在思考` → `正在调用工具` → `已完成`）时整行闪烁或宽度跳动。
- **交互行为与实现原理**：对文本字符建立稳定 ID，通过 `AnimatePresence mode="popLayout"` 与 `layoutId` 平滑过渡公共与变更字符。
- **适用场景**：Agent 运行阶段状态标签、按钮状态切换（如“发送”/“停止”或短状态词）。
- **不适用场景**：长段落文本、高频 token 流、需要频繁自动换行的多行文本。
- **官方文档与源码来源**：[Text Morph](https://motion-primitives.com/docs/text-morph) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/text-morph.tsx`
- **推荐参数与配置**：默认使用 `MOTION_TRANSITION.normal`；外层建议保留稳定对齐避免周围按钮抖动。
- **性能与无障碍约束**：仅用于 ≤ 20 字的短状态词；状态变化频率应低于 2Hz。
- **与现有组件体系兼容**：可嵌入 `RunActivityTimeline` 状态栏或按钮标签。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-009`)

### MP-010 · Continuous Value Transition — `SlidingNumber`
- **分类**：Continuous Value Transition（连续数值滚动） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：实时运行耗时、Token 计数或进度数值每秒跳变时视觉生硬。
- **交互行为与实现原理**：拆分数位并结合 `useSpring` + `useTransform` 驱动每位数字纵向滚动，支持小数与补零。
- **适用场景**：实时运行计时器（`12s`）、任务完成计数、轻量指标卡数字变化。
- **不适用场景**：高频毫秒级计时器、大表格批量数字列（会增加大量 MotionValue 订阅）。
- **官方文档与源码来源**：[Sliding Number](https://motion-primitives.com/docs/sliding-number) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/sliding-number.tsx`
- **推荐参数与配置**：外层容器必须加 `font-mono tabular-nums`，保证数字等宽不晃动。
- **性能与无障碍约束**：基于 `MotionValue` 驱动，不触发整行重排；`reducedMotion` 下直接显示目标数字。
- **与现有组件体系兼容**：可与 `useElapsedTimer` 配合用于状态栏。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-010`)

### MP-011 · Scroll Reading Progress — `ScrollProgress`
- **分类**：Scroll & Edge Affordance（滚动阅读进度） · **状态**：**已采纳 / 推荐**
- **解决的用户体验问题**：侧边工作区查看长报告/Markdown 产物时，用户缺乏当前阅读位置的轻量反馈。
- **交互行为与实现原理**：使用 `useScroll({ container: containerRef })` 监听容器滚动进度，经 `useSpring` 平滑后映射为 `scaleX` 进度条。
- **适用场景**：`TabbedSideWorkspace` 或产物预览器的长文档顶部吸顶进度条。
- **不适用场景**：短内容容器（无滚动条时不应显示）、聊天主消息流（已有自动贴底与回到底部按钮）。
- **官方文档与源码来源**：[Scroll Progress](https://motion-primitives.com/docs/scroll-progress) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/scroll-progress.tsx`
- **推荐参数与配置**：传入局部滚动容器 `containerRef` 与 `springOptions={MOTION_SPRING.pointer}`，使用 `scaleX`（GPU 合成）。
- **性能与无障碍约束**：`useScroll` + `useSpring` 全程运行在 `MotionValue` 上，零 React 重渲染。
- **与现有组件体系兼容**：与 `ArtifactViewer` / `FilePreviewRenderer` 滚动容器兼容。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-011`)

### MP-012 · Active Agent Highlight — `BorderTrail`
- **分类**：Indeterminate Progress / Focus（活跃边界轨迹） · **状态**：**已采纳 / 推荐（限运行态）**
- **解决的用户体验问题**：多 Agent 并行工作时，难以快速识别哪一个节点或子任务正在实时执行。
- **交互行为与实现原理**：通过沿圆角容器边缘运行的渐变光带（`offsetPath` / CSS 轨迹）标示活跃边界。
- **适用场景**：运行中（`running`）的 Agent 节点卡片、活跃子任务容器。
- **不适用场景**：**严禁用于静态卡片、已完成节点或普通输入框装饰**；终态必须立即卸载。
- **官方文档与源码来源**：[Border Trail](https://motion-primitives.com/docs/border-trail) · 本地 `apps/frontend/src/components/ui/upstream/motion-primitives/border-trail.tsx`
- **推荐参数与配置**：`size={60}`，色值使用语义 `--running` / `--primary` Token；仅在 `status === 'running'` 时挂载。
- **性能与无障碍约束**：同时运行数量建议 ≤ 3 个，避免多条持续动画抢占注意力；`reducedMotion` 下改为静态高亮边框。
- **与现有组件体系兼容**：与 React Flow 自定义节点及 `RunActivityTimeline` 兼容。
- **可交互参考示例**：Storybook `Motion Primitives/Showcase` (`MP-012`)

---

## 二、候选模式（Candidate · `MP-013` – `MP-020`）

> 仅记录设计模式与源码能力，**尚未引入本地代码库**。确有业务需求时，按 `reuse-policy.md` 审查后方可按需适配。

| ID | 模式名称 & 组件 | 分类 | 解决的 UX 问题 | 核心原理（源码审计） | 适用 / 不适用场景 | 兼容性 & 约束 | 官方文档 |
|---|---|---|---|---|---|---|---|
| **MP-013** | **Accordion** | Progressive Disclosure | 多组配置或 FAQ 需要互斥折叠管理 | `AnimatePresence` + `MotionConfig` + `Variants`，支持受控 `expandedValue` | 适用：设置页分组、多步检查项；不适用：单块工具详情（优先用已采纳 `Disclosure`） | 与 Radix `Accordion` 功能重叠，引入前需确认是否需要自定义动效 | [Accordion](https://motion-primitives.com/docs/accordion) |
| **MP-014** | **AnimatedNumber** | Continuous Value Transition | 仪表盘大字指标从 0 或旧值平滑过渡到新值 | `useSpring` + `useTransform` 驱动 `motion.span` 文本 | 适用：Dashboard 统计数字；不适用：高频计时器（优先用 `SlidingNumber`） | 需配合 `tabular-nums` 防布局抖动 | [Animated Number](https://motion-primitives.com/docs/animated-number) |
| **MP-015** | **Dialog**（基础版） | Coordinated Overlay | 通用对话框需要自定义 spring 进入退出 | `AnimatePresence` + `motion` + `Variants` | 适用：无特殊要求时**不引入**，本项目已有 `shadcn/ui Dialog` 与 `MorphingDialog` | **原则上不引入**，避免与 `shadcn/ui Dialog` 职责重叠 | [Dialog](https://motion-primitives.com/docs/dialog) |
| **MP-016** | **InView** | Viewport Entrance | 长页面/报告区块进入视口时按需显现 | `useInView` + `motion` + `Variants` | 适用：独立介绍页或长报告懒显现；不适用：聊天消息流与高频工作台 | 需设 `once: true` 避免反复回弹 | [In View](https://motion-primitives.com/docs/in-view) |
| **MP-017** | **ProgressiveBlur**（已引入） | Scroll & Edge Affordance | 滚动区域边缘生硬截断，缺乏可继续滚动暗示 | `HTMLMotionProps` + CSS `backdropFilter` / `maskImage` 渐变层 | 适用：横向芯片栏、长列表底部/顶部渐隐；不适用：纯文本阅读区遮挡正文 | 已适配 `components/ui/upstream/motion-primitives/progressive-blur.tsx`（`pointer-events-none`） | [Progressive Blur](https://motion-primitives.com/docs/progressive-blur) |
| **MP-018** | **TextLoop** | Semantic State Transition | 等待态多句状态提示轮播（如“正在检索… / 正在校验…”） | `AnimatePresence` 定时循环切换子项 | 适用：真实多阶段等待提示；不适用：伪造进度或静态文案 | 仅限真实等待态，终态立即卸载 | [Text Loop](https://motion-primitives.com/docs/text-loop) |
| **MP-019** | **ToolbarDynamic** | Adaptive Toolbar | 搜索栏与操作工具栏在有限空间内原位切换宽度 | `motion` + `MotionConfig` 协调容器尺寸与内容切换 | 适用：画布顶部浮动工具栏、紧凑筛选条；不适用：固定主导航 | 需验证键盘 Tab 顺序与焦点不丢失 | [Toolbar Dynamic](https://motion-primitives.com/docs/toolbar-dynamic) |
| **MP-020** | **ToolbarExpandable** | Adaptive Toolbar | 紧凑工具栏点击图标原地展开对应面板 | `AnimatePresence` + `motion` + `MotionConfig` | 适用：Studio 画布控制栏、调试浮窗；不适用：常规顶部页头 | 展开后需支持 `Escape` 与外部点击收起 | [Toolbar Expandable](https://motion-primitives.com/docs/toolbar-expandable) |

---

## 三、限制使用模式（Restricted · `MP-021` – `MP-033`）

> 以下模式偏重品牌展示、指针跟随或视觉特效。**严禁用于聊天消息流、表格、审批列表、表单等高频业务工作台**；仅限产品独立欢迎页/品牌入口/媒体对比等特定场景，且必须降级支持触屏与 `reducedMotion`。

| ID | 模式名称 & 组件 | 分类 | 实现原理（源码审计） | 限制适用场景 | 严禁场景 | 官方文档 |
|---|---|---|---|---|---|---|
| **MP-021** | **Spotlight**（已引入·限制使用） | Pointer Responsive | `useSpring` + `useTransform` 响应指针位置驱动径向光斑 | 产品欢迎页核心卡片、特色能力入口（`Card spotlight` 显式开启） | 聊天消息、表格、审批流、高密度管理页 | [Spotlight](https://motion-primitives.com/docs/spotlight) |
| **MP-022** | **GlowEffect** | Expressive Ambient | `motion` 动画化多色渐变光晕背景 | 极少数里程碑高亮或 AI 品牌入口 | 常驻边框装饰、普通业务卡片 | [Glow Effect](https://motion-primitives.com/docs/glow-effect) |
| **MP-023** | **Tilt** | Pointer Responsive (3D) | `useMotionValue` + `useSpring` + `useMotionTemplate` 计算 3D 透视旋转 | 独立展示页卡片 | 任何包含可点击表单/文本选中的工作台卡片 | [Tilt](https://motion-primitives.com/docs/tilt) |
| **MP-024** | **Magnetic** | Pointer Responsive | `useMotionValue` + `useSpring` 吸附指针位移 | 独立着陆页主 CTA | 高频工具栏按钮（导致误触与瞄准漂移） | [Magnetic](https://motion-primitives.com/docs/magnetic) |
| **MP-025** | **Cursor** | Custom Pointer | `useMotionValue` + `useSpring` + `AnimatePresence` 替换/跟随指针 | 画布协同标注或媒体展示 | 常规文档编辑、文本划选（干扰原生光标） | [Cursor](https://motion-primitives.com/docs/cursor) |
| **MP-026** | **Dock** | Pointer Magnification | `MotionValue` + `useTransform` 根据指针距离放大图标 | 独立桌面级工具栏演示 | 企业应用主导航（违背 Minimal Chrome） | [Dock](https://motion-primitives.com/docs/dock) |
| **MP-027** | **Carousel** | Media / Card Slider | `useMotionValue` 驱动横向滑动与指示器 | 多图产物对比或引导轮播 | 常规业务列表、表格数据 | [Carousel](https://motion-primitives.com/docs/carousel) |
| **MP-028** | **ImageComparison** | Media Diff Slider | `useMotionValue` + `useSpring` + `useTransform` 控制左右裁剪对比 | 图像/视觉生成前后对比 | 非视觉对比类的普通文本/数据展示 | [Image Comparison](https://motion-primitives.com/docs/image-comparison) |
| **MP-029** | **InfiniteSlider** | Continuous Marquee | `useMotionValue` + `animate` 无限循环滚动（支持 hover 减速） | 品牌 Logo 墙或模板样例展示 | 任何需要用户精确阅读或点击的业务数据 | [Infinite Slider](https://motion-primitives.com/docs/infinite-slider) |
| **MP-030** | **SpinningText** | Expressive Typography | `motion` 字符环形排列并持续旋转 | 品牌徽章装饰 | 企业工作台页面、状态指示 | [Spinning Text](https://motion-primitives.com/docs/spinning-text) |
| **MP-031** | **TextRoll** | Expressive Text | `motion` 字符沿 X 轴 3D 翻转进入 | 英雄区标题展示 | 流式输出、状态标签、高频更新文本 | [Text Roll](https://motion-primitives.com/docs/text-roll) |
| **MP-032** | **TextScramble** | Expressive Text | 字符乱码随机迭代收敛至目标文本 | 极客风演示标题 | 中文界面（乱码可读性差）、业务正文与状态 | [Text Scramble](https://motion-primitives.com/docs/text-scramble) |
| **MP-033** | **TextShimmerWave** | Expressive Text | 逐字符 3D 缩放+位移波浪效果 | 极少数品牌展示标题 | 常规思考状态提示（应使用更克制的 `TextShimmer` `MP-008`） | [Text Shimmer Wave](https://motion-primitives.com/docs/text-shimmer-wave) |

---

## 四、外部交互参考库边界（仅作设计参考，不引入运行时）

| 参考库 | 用途边界 | 仓库约束 |
|---|---|---|
| **Animate UI** (`https://animate-ui.com/`) | 学习带动画的基础组件、图标微交互与 shadcn 体系配合思路 | 禁止直接引入 NPM 包或混用组件库 |
| **Motion Examples** (`https://motion.dev/examples`) | 学习共享布局、手势、滚动与编排实现原理（免费示例 + `motion` MCP 检索） | 仅参考官方免费文档/示例，禁止购买付费 Motion+ |
| **Magic UI** (`https://magicui.design/`) | 了解光效、背景、边界等表现型动效设计思路 | **禁止直接用于业务页面与生产代码** |
| **Animations on the Web** (`https://animations.dev/`) | 学习 Web 动效手感与物理质感理论 | 仅作设计原理参考 |
