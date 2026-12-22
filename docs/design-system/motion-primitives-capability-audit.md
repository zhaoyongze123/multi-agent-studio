# Motion Primitives 全量 Demo 级能力审计与产品正向映射台账

> **设计方法论（强制）**：`需求 → 官方组件能力调研 → 官方演示选型 → 组件组合 → 业务适配 → 视觉验收`
> **最小审计单位**：**官方 Demo（共 96 个：94 个 `.tsx` 演示文件 + 2 个 `toolbar-*` 官方文档示例）**
> **上游基线**：`https://github.com/ibelick/motion-primitives`（`commit 120f64f6ca`，MIT 开源）
> **统一受保护上游目录**：`apps/frontend/src/components/ui/upstream/motion-primitives/`（18 个核心组件已统一纳入 `pnpm lint:governance` SHA-256 校验，旧目录 `components/motion-primitives/` 已清理消灭）

---

## 一、已统一纳入 SHA-256 保护的 18 个官方上游组件

1. **原样零字节修改（13 个）**：`animated-background.tsx`、`border-trail.tsx`、`in-view.tsx`、`magnetic.tsx`、`morphing-dialog.tsx`、`progressive-blur.tsx`、`spotlight.tsx`、`text-effect.tsx`、`text-morph.tsx`、`text-roll.tsx`、`text-shimmer.tsx`、`tilt.tsx`、`transition-panel.tsx`。
2. **仅 TypeScript 类型兼容标注（5 个，DOM/样式/动效零修改，均已登记 `allowedDeviations`）**：`animated-group.tsx`、`disclosure.tsx`、`glow-effect.tsx`、`scroll-progress.tsx`、`sliding-number.tsx`。

---

## 二、重点重新评估结论（取消主观排除，先看官方 Demo 实际效果）

| 组件 | 官方 Demo 核心机制 | 重新评估后的正向产品场景 | 落地阶段 |
|---|---|---|---|
| `Dock` | `apple-style-dock`：指针距离驱动邻近图标缩放 | 消息操作栏、浮动快捷工具栏 | Stage 2 Batch B 实测评估 |
| `GlowEffect` | `glow-effect-button` / `card-background` / `card-mode` | 应用广场入口卡片、Agent Logo 柔光边框 | **Stage 2 Batch A 落地** |
| `Magnetic` | `magnetic-basic` / `magnetic-nested`：轻柔指针磁吸 | Composer 主发送按钮、关键快捷操作 | **Stage 2 Batch A 落地** |
| `InView` | `in-view-basic` / `basic-multiple` / `images-grid` | 应用广场卡片网格、产物列表视口入场 | **Stage 2 Batch A 落地** |
| `MorphingPopover` | `morphing-popover-basic` / `textarea` / `custom` | 引用详情原地浮层、输入框快捷反馈菜单 | Stage 2 Batch B 候选 |
| `ToolbarDynamic` | `toolbar-dynamic`：按钮平滑展开为搜索输入条 | 历史会话搜索、列表顶部快速检索 | Stage 2 Batch B 候选 |
| `ToolbarExpandable` | `toolbar-expandable`：多 Tab 自适应高度工具面板 | Composer 附件与工具选择面板 | Stage 2 Batch B 候选 |
| `ImageComparison` | `image-comparison-basic` / `spring` / `hover` | Agent 生成图片修改前后对比预览 | Stage 2 Batch B 候选 |
| `InfiniteSlider` | `infinite-slider-basic` / `hover-speed` / `vertical` | 应用支持的模型能力/品牌展示条 | Stage 2 Batch B 候选 |

---

## 三、96 个官方 Demo 全量源码级审计表（按 Demo 逐一映射）

| # | 核心组件 | 官方演示 Demo | 交互触发 | 源码关键参数/组合特征 | 正向产品应用场景 | 状态 |
|---|---|---|---|---|---|---|
| 1 | `accordion` | `accordion-basic` | input/slider | 70 lines | 管理端配置/说明折叠 | Stage 2 Batch C 候选 |
| 2 | `accordion` | `accordion-icons` | input/slider | transition:duration: 0.2, ease: 'easeInOut' | 管理端配置/说明折叠 | Stage 2 Batch C 候选 |
| 3 | `accordion` | `accordion-variant` | mount | transition:type: 'spring', stiffness: 120, damping: 20 | 管理端配置/说明折叠 | Stage 2 Batch C 候选 |
| 4 | `animated-background` | `animated-card-background-hover` | hover | transition:type: 'spring', bounce: 0.2, duration: 0.6, | 导航/历史会话/Tabs/分段控件 | Stage 1 已保护 + Batch A 落地 |
| 5 | `animated-background` | `animated-tabs-hover` | hover | transition:type: 'spring', bounce: 0.2, duration: 0.3, | 导航/历史会话/Tabs/分段控件 | Stage 1 已保护 + Batch A 落地 |
| 6 | `animated-background` | `animated-tabs` | mount | transition:type: 'spring', bounce: 0.2, duration: 0.3, | 导航/历史会话/Tabs/分段控件 | Stage 1 已保护 + Batch A 落地 |
| 7 | `animated-background` | `segmented-control` | mount | transition:ease: 'easeInOut', duration: 0.2, | 导航/历史会话/Tabs/分段控件 | Stage 1 已保护 + Batch A 落地 |
| 8 | `animated-group` | `animated-group-custom-variants-2` | mount | 64 lines | 欢迎页推荐卡/应用广场/文件列表入场 | Stage 2 已保护并复用 |
| 9 | `animated-group` | `animated-group-custom-variants` | mount | 55 lines | 欢迎页推荐卡/应用广场/文件列表入场 | Stage 2 已保护并复用 |
| 10 | `animated-group` | `animated-group-preset` | mount | preset:scale | 欢迎页推荐卡/应用广场/文件列表入场 | Stage 2 已保护并复用 |
| 11 | `animated-number` | `animated-number-basic` | mount/interval | 34 lines | Dashboard KPI / Token 与耗时统计 | Stage 2 Batch B 候选 |
| 12 | `animated-number` | `animated-number-counter` | click | 34 lines | Dashboard KPI / Token 与耗时统计 | Stage 2 Batch B 候选 |
| 13 | `animated-number` | `animated-number-in-view` | inView | 28 lines | Dashboard KPI / Token 与耗时统计 | Stage 2 Batch B 候选 |
| 14 | `border-trail` | `border-trail-card-1` | mount | 27 lines | 运行中 Workflow 节点 / 思考态容器 | Stage 2 已保护并复用 |
| 15 | `border-trail` | `border-trail-card-2` | click | transition:ease: [0, 0.5, 0.8, 0.5], duration: 4, repeat: 2 | 运行中 Workflow 节点 / 思考态容器 | Stage 2 已保护并复用 |
| 16 | `border-trail` | `border-trail-textarea` | mount | 14 lines | 运行中 Workflow 节点 / 思考态容器 | Stage 2 已保护并复用 |
| 17 | `carousel` | `carousel-basic` | mount | 41 lines | 应用广场精选横幅 / 多图产物轮播 | Stage 2 Batch B 候选 |
| 18 | `carousel` | `carousel-custom-indicator` | click | 47 lines | 应用广场精选横幅 / 多图产物轮播 | Stage 2 Batch B 候选 |
| 19 | `carousel` | `carousel-custom-sizes` | mount | 54 lines | 应用广场精选横幅 / 多图产物轮播 | Stage 2 Batch B 候选 |
| 20 | `carousel` | `carousel-spacing` | mount | 58 lines | 应用广场精选横幅 / 多图产物轮播 | Stage 2 Batch B 候选 |
| 21 | `cursor` | `cursor-1` | mount | transition:ease: 'easeInOut', duration: 0.15, | 画布/卡片自定义跟随标签 | 需真实效果评估后决定 |
| 22 | `cursor` | `cursor-2` | mount | transition:ease: 'easeInOut', duration: 0.15, | 画布/卡片自定义跟随标签 | 需真实效果评估后决定 |
| 23 | `cursor` | `cursor-3` | mount | transition:type: 'spring', duration: 0.3, bounce: 0.1, | 画布/卡片自定义跟随标签 | 需真实效果评估后决定 |
| 24 | `dialog` | `dialog-basic` | input/slider | 48 lines | 通用弹窗过渡 | 保留 shadcn/Radix 底座，按需对照 |
| 25 | `dialog` | `dialog-controlled` | click, input/slider | 53 lines | 通用弹窗过渡 | 保留 shadcn/Radix 底座，按需对照 |
| 26 | `dialog` | `dialog-custom-backdrop` | input/slider | 48 lines | 通用弹窗过渡 | 保留 shadcn/Radix 底座，按需对照 |
| 27 | `dialog` | `dialog-custom-exit` | input/slider | 73 lines | 通用弹窗过渡 | 保留 shadcn/Radix 底座，按需对照 |
| 28 | `dialog` | `dialog-custom-variants-transtion` | input/slider | 68 lines | 通用弹窗过渡 | 保留 shadcn/Radix 底座，按需对照 |
| 29 | `disclosure` | `disclosure-basic` | mount | 31 lines | Agent 思考过程 / 工具调用 / 参数面板 | Stage 2 已保护并复用 |
| 30 | `disclosure` | `disclosure-card` | click | 82 lines | Agent 思考过程 / 工具调用 / 参数面板 | Stage 2 已保护并复用 |
| 31 | `dock` | `apple-style-dock` | scroll | 82 lines | 消息操作栏 / 浮动工具栏（需先看实际效果） | Stage 2 Batch B 候选（已取消主观排除） |
| 32 | `glow-effect` | `glow-effect-button` | mount | mode:colorShift | Agent Logo / 应用入口 / 精选卡片 | Stage 1/2 已保护 + Batch A 落地 |
| 33 | `glow-effect` | `glow-effect-card-background` | mount | mode:static | Agent Logo / 应用入口 / 精选卡片 | Stage 1/2 已保护 + Batch A 落地 |
| 34 | `glow-effect` | `glow-effect-card-mode` | click | mode:colorShift ; transition:duration: 0.2, ease: 'easeOut', | Agent Logo / 应用入口 / 精选卡片 | Stage 1/2 已保护 + Batch A 落地 |
| 35 | `image-comparison` | `image-comparison-basic` | input/slider | 24 lines | Agent 生成图像前后对比产物预览 | Stage 2 Batch B 候选 |
| 36 | `image-comparison` | `image-comparison-custom-slider` | input/slider | 26 lines | Agent 生成图像前后对比产物预览 | Stage 2 Batch B 候选 |
| 37 | `image-comparison` | `image-comparison-hover` | hover, input/slider | 27 lines | Agent 生成图像前后对比产物预览 | Stage 2 Batch B 候选 |
| 38 | `image-comparison` | `image-comparison-spring` | hover, input/slider | 30 lines | Agent 生成图像前后对比产物预览 | Stage 2 Batch B 候选 |
| 39 | `in-view` | `in-view-basic-multiple` | inView, scroll | transition:duration: 0.3, ease: 'easeInOut' | 应用广场网格 / 产物列表滚动入场 | Stage 1/2 已保护 + Batch A 落地 |
| 40 | `in-view` | `in-view-basic` | inView, scroll | transition:duration: 0.3, ease: 'easeInOut' | 应用广场网格 / 产物列表滚动入场 | Stage 1/2 已保护 + Batch A 落地 |
| 41 | `in-view` | `in-view-images-grid` | inView, scroll | 64 lines | 应用广场网格 / 产物列表滚动入场 | Stage 1/2 已保护 + Batch A 落地 |
| 42 | `infinite-slider` | `infinite-slider-basic` | input/slider | 39 lines | 应用支持的模型品牌/能力展示条 | Stage 2 Batch B 候选（已取消主观排除） |
| 43 | `infinite-slider` | `infinite-slider-hover-speed` | input/slider | 39 lines | 应用支持的模型品牌/能力展示条 | Stage 2 Batch B 候选（已取消主观排除） |
| 44 | `infinite-slider` | `infinite-slider-vertical` | input/slider | 73 lines | 应用支持的模型品牌/能力展示条 | Stage 2 Batch B 候选（已取消主观排除） |
| 45 | `magnetic` | `magnetic-basic` | mount | 15 lines | 发送按钮 / 快捷操作 CTA 微磁吸 | Stage 1/2 已保护 + Batch A 落地 |
| 46 | `magnetic` | `magnetic-nested` | input/slider | 29 lines | 发送按钮 / 快捷操作 CTA 微磁吸 | Stage 1/2 已保护 + Batch A 落地 |
| 47 | `morphing-dialog` | `morphing-dialog-basic-1` | mount | transition:type: 'spring', bounce: 0.05, duration: 0.25, | 应用详情 / 附件与产物连续展开预览 | Stage 1 已保护 + Batch A 落地 |
| 48 | `morphing-dialog` | `morphing-dialog-basic-2` | scroll | transition:type: 'spring', stiffness: 200, damping: 24, | 应用详情 / 附件与产物连续展开预览 | Stage 1 已保护 + Batch A 落地 |
| 49 | `morphing-dialog` | `morphing-dialog-image` | mount | transition:duration: 0.3, ease: 'easeInOut', | 应用详情 / 附件与产物连续展开预览 | Stage 1 已保护 + Batch A 落地 |
| 50 | `morphing-popover` | `morphing-popover-basic` | input/slider | 78 lines | 引用来源预览 / 输入框快捷工具菜单 | Stage 2 Batch B 候选 |
| 51 | `morphing-popover` | `morphing-popover-custom-transition-variants` | input/slider | transition:duration: 0.25, ease: 'easeOut', | 引用来源预览 / 输入框快捷工具菜单 | Stage 2 Batch B 候选 |
| 52 | `morphing-popover` | `morphing-popover-textarea` | click | transition:type: 'spring', bounce: 0.05, duration: 0.3, | 引用来源预览 / 输入框快捷工具菜单 | Stage 2 Batch B 候选 |
| 53 | `progressive-blur` | `progressive-blur-basic` | mount | 25 lines | 主对话/工作区/侧边栏滚动边缘模糊 | Stage 1 已保护 + Batch A 落地 |
| 54 | `progressive-blur` | `progressive-blur-hover` | mount | transition:duration: 0.2, ease: 'easeOut' | 主对话/工作区/侧边栏滚动边缘模糊 | Stage 1 已保护 + Batch A 落地 |
| 55 | `progressive-blur` | `progressive-blur-slider` | input/slider | 49 lines | 主对话/工作区/侧边栏滚动边缘模糊 | Stage 1 已保护 + Batch A 落地 |
| 56 | `scroll-progress` | `scroll-progress-basic-1` | scroll | 36 lines | 长篇 Markdown 产物 / 节点详情滚动进度 | Stage 2 已保护并复用 |
| 57 | `scroll-progress` | `scroll-progress-basic-2` | scroll | 51 lines | 长篇 Markdown 产物 / 节点详情滚动进度 | Stage 2 已保护并复用 |
| 58 | `scroll-progress` | `scroll-progress-basic-3` | scroll | 41 lines | 长篇 Markdown 产物 / 节点详情滚动进度 | Stage 2 已保护并复用 |
| 59 | `sliding-number` | `clock` | mount/interval | 25 lines | 计时器 / 任务完成计数 / 分页与 KPI | Stage 2 已保护并复用 |
| 60 | `sliding-number` | `sliding-basic` | mount/interval | transition:ease: [1, 0, 0.35, 0.95], duration: 1.5, delay:  | 计时器 / 任务完成计数 / 分页与 KPI | Stage 2 已保护并复用 |
| 61 | `sliding-number` | `sliding-slider` | input/slider | 27 lines | 计时器 / 任务完成计数 / 分页与 KPI | Stage 2 已保护并复用 |
| 62 | `spinning-text` | `spinning-text-basic` | mount | 14 lines | 品牌/应用徽章环形文字 | 低频品牌点缀候选 |
| 63 | `spinning-text` | `spinning-text-custom-transition` | mount | transition:ease: 'easeInOut', repeat: Infinity, | 品牌/应用徽章环形文字 | 低频品牌点缀候选 |
| 64 | `spinning-text` | `spinning-text-custom-variants` | mount | 43 lines | 品牌/应用徽章环形文字 | 低频品牌点缀候选 |
| 65 | `spotlight` | `spotlight-basic` | mount | 36 lines | 对话欢迎页环境光 / 应用广场卡片柔光 | Stage 1 已保护 + Batch A 落地 |
| 66 | `spotlight` | `spotlight-border` | mount | 14 lines | 对话欢迎页环境光 / 应用广场卡片柔光 | Stage 1 已保护 + Batch A 落地 |
| 67 | `spotlight` | `spotlight-custom-color` | mount | 43 lines | 对话欢迎页环境光 / 应用广场卡片柔光 | Stage 1 已保护 + Batch A 落地 |
| 68 | `text-effect` | `text-effect-custom-delay` | mount | preset:blur | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 69 | `text-effect` | `text-effect-exit` | mount/interval | 62 lines | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 70 | `text-effect` | `text-effect-line` | mount | 38 lines | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 71 | `text-effect` | `text-effect-per-char` | mount | preset:fade | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 72 | `text-effect` | `text-effect-per-word` | mount | preset:blur | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 73 | `text-effect` | `text-effect-preset` | mount | preset:slide | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 74 | `text-effect` | `text-effect-speed` | mount | preset:fade-in-blur | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 75 | `text-effect` | `text-effect-variants` | mount | 53 lines | 欢迎页主标题 / 副标题 / 引导语（按演示区分） | Stage 1 已保护 + Batch A 落地 |
| 76 | `text-loop` | `text-loop-basic` | mount | 13 lines | 欢迎页示例提示词轮换 | Stage 2 Batch B 候选 |
| 77 | `text-loop` | `text-loop-custom-variants-transition` | mount | transition:type: 'spring', stiffness: 900, damping: 80, mas | 欢迎页示例提示词轮换 | Stage 2 Batch B 候选 |
| 78 | `text-loop` | `text-loop-on-index` | mount | transition:type: 'spring', stiffness: 150, damping: 19, mas | 欢迎页示例提示词轮换 | Stage 2 Batch B 候选 |
| 79 | `text-morph` | `text-morph-button` | click | 17 lines | 发送/停止、复制/已复制、状态切换 | Stage 1 已保护 + Batch A 落地 |
| 80 | `text-morph` | `text-morph-input` | input/slider | 23 lines | 发送/停止、复制/已复制、状态切换 | Stage 1 已保护 + Batch A 落地 |
| 81 | `text-roll` | `text-roll-basic` | mount | 10 lines | 欢迎页问候语 / 关键标签 3D 翻转 | Stage 1 已保护 + Batch A 落地 |
| 82 | `text-roll` | `text-roll-custom-transition-delay` | mount | transition:ease: [0.175, 0.885, 0.32, 1.1], | 欢迎页问候语 / 关键标签 3D 翻转 | Stage 1 已保护 + Batch A 落地 |
| 83 | `text-roll` | `text-roll-custom-variants` | mount | 22 lines | 欢迎页问候语 / 关键标签 3D 翻转 | Stage 1 已保护 + Batch A 落地 |
| 84 | `text-scramble` | `text-scramble-basic` | mount | 10 lines | 代码/技术向应用标语交互 | 低频技术标语候选 |
| 85 | `text-scramble` | `text-scramble-custom-char-duration` | mount | 14 lines | 代码/技术向应用标语交互 | 低频技术标语候选 |
| 86 | `text-scramble` | `text-scramble-custom-trigger` | mount | 26 lines | 代码/技术向应用标语交互 | 低频技术标语候选 |
| 87 | `text-shimmer-wave` | `text-shimmer-wave-basic` | mount | 10 lines | 轻量多字符波浪等待提示 | Stage 2 Batch B 候选 |
| 88 | `text-shimmer-wave` | `text-shimmer-wave-color` | mount | 17 lines | 轻量多字符波浪等待提示 | Stage 2 Batch B 候选 |
| 89 | `text-shimmer` | `text-shimmer-basic` | mount | 10 lines | 真实等待态（正在思考 / 工具执行中） | Stage 2 已保护并复用 |
| 90 | `text-shimmer` | `text-shimmer-color` | mount | 13 lines | 真实等待态（正在思考 / 工具执行中） | Stage 2 已保护并复用 |
| 91 | `tilt` | `tilt-card-1` | mount | 27 lines | 应用广场卡片 3D 空间倾斜（配合 Spotlight） | Stage 1 已保护 + Batch A 落地 |
| 92 | `tilt` | `tilt-spotlight` | mount | 45 lines | 应用广场卡片 3D 空间倾斜（配合 Spotlight） | Stage 1 已保护 + Batch A 落地 |
| 93 | `toolbar-dynamic` | `toolbar-dynamic` | mount | 22 lines | 历史会话搜索 / 列表顶部展开搜索条 | Stage 2 Batch B 候选 |
| 94 | `toolbar-expandable` | `toolbar-expandable` | mount | 23 lines | Composer 输入框附件与工具选择面板 | Stage 2 Batch B 候选 |
| 95 | `transition-panel` | `transition-panel-card` | click, mount/interval | 146 lines | 右侧工作区 Tab / 管理端设置 / 数据表状态切换 | Stage 1 已保护 + Batch A 落地 |
| 96 | `transition-panel` | `transition-panel-tabs` | click | transition:duration: 0.2, ease: 'easeInOut' | 右侧工作区 Tab / 管理端设置 / 数据表状态切换 | Stage 1 已保护 + Batch A 落地 |
