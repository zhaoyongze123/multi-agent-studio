# 企业 AI Native 工作台动效设计原则

本文件从四大官方设计系统提炼适用于 Multi-Agent Studio 的动效设计原则。**只吸收交互思想与参数体系，不照搬外部视觉风格。**

## 1. 外部权威来源

| 来源 | 优先级 | 核心职责 | 官方文档 |
|---|---|---|---|
| **Apple HIG · Motion** | P0 · 设计原则 | 有目的的动效、空间连续性、可中断、高频操作克制 | https://developer.apple.com/design/human-interface-guidelines/motion |
| **IBM Carbon · Motion** | P0 · 企业级动效语言 | Productive Motion（生产力型）与 Expressive Motion（表现型）分流 | https://www.carbondesignsystem.com/building-blocks/foundations/motion/overview |
| **Material Design 3 · Motion** | P0 · 参数与编排 | Spatial vs Effects 弹簧、缓动曲线、时长层级、过渡编排 | https://m3.material.io/styles/motion/overview |
| **Microsoft Fluent 2** | P1 · 复杂工作台 | 高密度信息层次、状态一致性、跨表面协同反馈 | https://fluent2.microsoft.design/ |

## 2. 核心设计原则（Multi-Agent Studio 准则）

### 原则一：有目的而非装饰（Purposeful Motion — Apple HIG）
- 每个动画必须回答一个用户问题：“它从哪里来？”“它现在在干什么？”“它和刚才的控件是什么关系？”
- 反对为了动画而动画；高频重复操作（如打字输入、连续切换消息、表格筛选、快捷命令）必须保持克制、即时响应。

### 原则二：生产力型动效优先（Productive over Expressive — IBM Carbon）
- **Productive Motion（默认，占比 90%+）**：追求秒开、零阻断、短时长（120ms–200ms）、无多余回弹。适用于对话流、Tab 切换、工具折叠、表单、表格、节点配置抽屉。
- **Expressive Motion（严格受限）**：仅用于空会话欢迎页初次入场、关键里程碑完成或产品级展示，时长不超过 280ms–320ms，且必须可被用户立即输入/点击打断。

### 原则三：空间连续性与因果关系（Spatial Continuity — Apple HIG & M3）
- 同级导航/Tab 切换用共享元素过渡（`layoutId`）建立位置连续性，避免选中态瞬移。
- 触发器到浮层/详情预览（如来源芯片 → 速览浮层、产物卡片 → 全屏预览）优先使用形态变换（Morphing），让用户感知展开前后属于同一实体。

### 原则四：随时可中断（Interruptible by Design — Apple HIG）
- 用户在动画尚未结束时再次点击、切换 Tab、滚动或关闭面板，动画必须立即平滑转向新目标，**禁止锁定界面或等待动画播完才响应事件**。
- 优先使用基于目标状态的声明式弹簧/缓动（Motion `animate` / `layout`）而非阻塞式定时器。

### 原则五：动效即真实状态（Truthful Runtime Semantics — 项目红线）
- 运行中流光（`TextShimmer`）、呼吸边框（`BorderTrail`）只能绑定真实后端 SSE 流式态或节点 `running` 状态；终态（`succeeded` / `failed` / `cancelled`）必须立刻静止。
- 禁止用动画虚构未发生的工具调用、Token 流或数据流向。

### 原则六：默认合成器性能与无障碍（Performance & Accessibility）
- **GPU 优先**：优先动画化 `transform`（`x`/`y`/`scale`/`rotate`）、`opacity`、`clipPath`、`filter`；尺寸/位置随布局改变时使用 Motion `layout` 或 CSS `grid-template-rows`，禁止逐帧动画 `width`/`height`/`top`/`left`。
- **高频状态不触发 React 重渲染**：指针跟随、滚动进度、连续数值映射必须使用 `MotionValue` + `useSpring` + `useTransform`，严禁在 `onMouseMove` / `onScroll` 中 `setState`。
- **尊重减弱动态效果**：全局挂载 `<MotionConfig reducedMotion="user">`，并在 CSS `@media (prefers-reduced-motion: reduce)` 下关闭持续呼吸/流动动画，同时保留完整文字与静态状态指示。
