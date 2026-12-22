# Motion Primitives 全量能力审计与产品正向映射台账（Stage 1）

> **设计方法论（强制）**：`需求 → 官方组件能力调研 → 官方演示选型 → 组件组合 → 业务适配 → 视觉验收`
> **上游基线**：`https://github.com/ibelick/motion-primitives`（`commit 120f64f6ca`，MIT 开源）
> **保护目录**：`apps/frontend/src/components/ui/upstream/motion-primitives/`（零字节修改，受 `pnpm lint:governance` SHA-256 强制校验）

本台账基于 **官方组件能力驱动（Component Capability-Driven）** 原则，完整盘点 Motion Primitives 官方仓库 `components/core/` 的 **33 个核心组件** 与 `app/docs/` 下 **92 个官方演示变体**，并正向映射到 Multi-Agent Studio 的 **11 个核心产品区域**。

---

## 一、Stage 1 已原样引入的 9 个受保护上游组件

以下 9 个组件已通过 `gh api` 从 `ibelick/motion-primitives@120f64f6ca` 原样下载至 `apps/frontend/src/components/ui/upstream/motion-primitives/`，并在 [asset-registry.json](asset-registry.json) 的 `protectedUpstreamFiles` 中登记 SHA-256：

| 组件文件 | 核心导出 | 原生交互能力 | Stage 2 首要业务落点 |
|---|---|---|---|
| `animated-background.tsx` | `AnimatedBackground` | `layoutId` 共享背景在 Hover / Click 间连续滑动 | 侧边栏导航、历史会话、Tabs、分段控件 |
| `morphing-dialog.tsx` | `MorphingDialog` 等 8 个复合导出 | 触发器到弹层的空间变形、ESC/外部点击关闭、焦点与滚动锁定 | 附件/产物预览、应用广场详情展开 |
| `progressive-blur.tsx` | `ProgressiveBlur` | 8 层渐进高斯模糊遮罩（`top`/`bottom`/`left`/`right`） | 对话列表/长产物/侧边栏滚动边缘 |
| `spotlight.tsx` | `Spotlight` | `useSpring` + `useMotionTemplate` 驱动的指针响应柔光 | 对话欢迎页环境光、应用广场精选卡片 |
| `text-effect.tsx` | `TextEffect` | 按字/词/行拆分入场与退出预设（`blur`/`fade`/`slide`/`scale`） | 对话欢迎页主标题与引导副标题 |
| `text-morph.tsx` | `TextMorph` | 按字符 `layoutId` 平滑形变 | 发送/停止按钮、Agent 运行态文案切换 |
| `text-roll.tsx` | `TextRoll` | 3D X 轴翻转入场/退出字符动画 | 欢迎页提示词/副标题、关键状态标签 |
| `tilt.tsx` | `Tilt` | `useMotionValue` + `useSpring` + `useTransform` 3D 透视倾斜 | 应用广场卡片空间交互 |
| `transition-panel.tsx` | `TransitionPanel` | `AnimatePresence` 驱动的索引切换内容过渡 | 右侧工作区 Tab 内容、管理端配置面板 |

---

## 二、33 个官方组件 × 92 个演示变体全量正向审计

| # | 官方组件 (`components/core/`) | 官方演示变体 (`app/docs/`) | 视觉与交互能力 | 正向映射的产品场景 | Stage 1 决策 |
|---|---|---|---|---|---|
| 1 | `accordion` | `accordion-basic`, `accordion-icons`, `accordion-variant` (3) | 单/多段展开、图标旋转、容器高度连续过渡 | 管理端分段配置、长FAQ/说明 | **Stage 2 候选**（已有 `shadcn/ui` + `disclosure`） |
| 2 | `animated-background` | `animated-card-background-hover`, `animated-tabs-hover`, `animated-tabs`, `segmented-control` (4) | `layoutId` 共享高亮底色在 Hover/Click 项间滑动 | 历史会话、主导航、Tabs、工具栏模式切换 | **Stage 1 已原样引入** |
| 3 | `animated-group` | `animated-group-custom-variants-2`, `animated-group-custom-variants`, `animated-group-preset` (3) | 有限子项错峰入场（`blur-slide`/`scale`/`swing`） | 欢迎页推荐卡片（≤6 项）、应用广场首屏 | **已采纳**（`components/motion-primitives/`） |
| 4 | `animated-number` | `animated-number-basic`, `animated-number-counter`, `animated-number-in-view` (3) | 连续数值插值动画（含进入视口触发） | Dashboard KPI、Token/耗时统计 | **Stage 2 候选**（配合 `sliding-number` 评估） |
| 5 | `border-trail` | `border-trail-card-1`, `border-trail-card-2`, `border-trail-textarea` (3) | 沿边框运行的流光光点（仅真实运行态） | 正在运行的 Workflow 节点、实时思考区 | **已采纳**（`components/motion-primitives/`） |
| 6 | `carousel` | `carousel-basic`, `carousel-custom-indicator`, `carousel-custom-sizes`, `carousel-spacing` (4) | 多项横向滑动容器、指示器与间距控制 | 应用广场推荐横幅、多图产物对比 | **暂缓**（当前产品无轮播强需求） |
| 7 | `cursor` | `cursor-1`, `cursor-2`, `cursor-3` (3) | 自定义跟随指针徽章/气泡 | 画布预览演示 | **限制使用**（企业高频工作台避免劫持系统指针） |
| 8 | `dialog` | `dialog-basic`, `dialog-controlled`, `dialog-custom-backdrop`, `dialog-custom-exit`, `dialog-custom-variants-transtion` (5) | Motion 驱动弹窗进入/退出与自定义遮罩 | 通用弹窗（若需替代静态 Radix 动效） | **暂缓**（通用弹窗保持 `shadcn/ui` Radix 底座） |
| 9 | `disclosure` | `disclosure-basic`, `disclosure-card` (2) | 触发器与展开内容高度/透明度协调 | 多 Agent 思考过程、工具调用折叠、参数面板 | **已采纳**（`components/motion-primitives/`） |
| 10 | `dock` | `apple-style-dock` (1) | macOS Dock 邻近放大交互 | 浮动工具栏演示 | **限制使用**（非桌面 Dock 形态产品） |
| 11 | `glow-effect` | `glow-effect-button`, `glow-effect-card-background`, `glow-effect-card-mode` (3) | 多模式动态渐变光晕（呼吸/旋转/流光） | 高亮 CTA（仅低频引导） | **限制使用**（避免高密度页面视觉噪点） |
| 12 | `image-comparison` | `image-comparison-basic`, `image-comparison-custom-slider`, `image-comparison-hover`, `image-comparison-spring` (4) | 拖拽/悬停分屏对比滑杆 | 视觉对比产物预览 | **Stage 2 候选**（多模态图片对比场景） |
| 13 | `in-view` | `in-view-basic-multiple`, `in-view-basic`, `in-view-images-grid` (3) | 进入视口时触发一次性或重复动画 | 长页说明/模板展示 | **暂缓**（工作台以即时可见为主） |
| 14 | `infinite-slider` | `infinite-slider-basic`, `infinite-slider-hover-speed`, `infinite-slider-vertical` (3) | 无缝循环滚动条带（支持悬停变速） | 品牌 Logo 墙 | **限制使用**（营销向，不适合企业工作台） |
| 15 | `magnetic` | `magnetic-basic`, `magnetic-nested` (2) | 指针靠近时轻微磁吸位移 | 欢迎页主 CTA/图标微交互 | **Stage 2 候选**（小范围克制试用） |
| 16 | `morphing-dialog` | `morphing-dialog-basic-1`, `morphing-dialog-basic-2`, `morphing-dialog-image` (3) | 卡片/缩略图到详情弹窗的空间连续变形 | 附件预览、产物预览、应用广场详情 | **Stage 1 已原样引入** |
| 17 | `morphing-popover` | `morphing-popover-basic`, `morphing-popover-custom-transition-variants`, `morphing-popover-textarea` (3) | 按钮原地变形为气泡输入/详情浮层 | 输入框快捷指令/反馈、引用来源预览 | **Stage 2 候选**（替换此前已退役的自研版） |
| 18 | `progressive-blur` | `progressive-blur-basic`, `progressive-blur-hover`, `progressive-blur-slider` (3) | 边缘渐进模糊遮罩（静止/悬停/滑块联动） | 主对话滚动边界、侧边栏列表、长产物区 | **Stage 1 已原样引入** |
| 19 | `scroll-progress` | `scroll-progress-basic-1`, `scroll-progress-basic-2`, `scroll-progress-basic-3` (3) | 绑定容器滚动条的顶部进度条 | 长篇 Markdown 产物、文档预览 | **已采纳**（`components/motion-primitives/`） |
| 20 | `sliding-number` | `clock`, `sliding-basic`, `sliding-slider` (3) | 数字逐位上下滚动切换 | 耗时计时、已完成步骤计数、KPI 指标 | **已采纳**（`components/motion-primitives/`） |
| 21 | `spinning-text` | `spinning-text-basic`, `spinning-text-custom-transition`, `spinning-text-custom-variants` (3) | 环形旋转文字印章 | 品牌徽章 | **限制使用**（仅品牌装饰场景） |
| 22 | `spotlight` | `spotlight-basic`, `spotlight-border`, `spotlight-custom-color` (3) | 指针跟随径向柔光/发光边框 | 对话欢迎页主题背景、应用广场特色入口 | **Stage 1 已原样引入** |
| 23 | `text-effect` | `text-effect-custom-delay`, `text-effect-exit`, `text-effect-line`, `text-effect-per-char`, `text-effect-per-word`, `text-effect-preset`, `text-effect-speed`, `text-effect-variants` (8) | 按字/词/行精确编排文字出现与退出 | 对话欢迎页标题/引导语（禁止用于流式正文） | **Stage 1 已原样引入** |
| 24 | `text-loop` | `text-loop-basic`, `text-loop-custom-variants-transition`, `text-loop-on-index` (3) | 多条短句轮播切换 | 欢迎页示例提示词轮换 | **Stage 2 候选** |
| 25 | `text-morph` | `text-morph-button`, `text-morph-input` (2) | 相同字符保留位置的语义文本形变 | 发送/停止、复制/已复制、执行状态切换 | **Stage 1 已原样引入** |
| 26 | `text-roll` | `text-roll-basic`, `text-roll-custom-transition-delay`, `text-roll-custom-variants` (3) | 字符 3D 翻转入场/退出 | 欢迎页问候语、关键状态徽标切换 | **Stage 1 已原样引入** |
| 27 | `text-scramble` | `text-scramble-basic`, `text-scramble-custom-char-duration`, `text-scramble-custom-trigger` (3) | 字符乱码解码效果 | 极客/代码主题标语 | **限制使用**（可读性优先，不用于核心状态） |
| 28 | `text-shimmer` | `text-shimmer-basic`, `text-shimmer-color` (2) | 单行文字高光扫过（真实等待态） | 「正在思考…」、工具执行中标题 | **已采纳**（`components/motion-primitives/`） |
| 29 | `text-shimmer-wave` | `text-shimmer-wave-basic`, `text-shimmer-wave-color` (2) | 逐字符波浪缩放+流光 | 轻量加载提示 | **Stage 2 候选**（仅替代高强度等待态评估） |
| 30 | `tilt` | `tilt-card-1`, `tilt-spotlight` (2) | 指针驱动 3D 倾斜（可与 `Spotlight` 组合） | 应用广场应用卡片、模板入口卡片 | **Stage 1 已原样引入** |
| 31 | `toolbar-dynamic` | docs 示例（`app/docs/toolbar-dynamic`） | 按钮点击展开为搜索/输入工具条 | 对话/列表顶部轻量工具条 | **Stage 2 候选**（需按 `app/docs/toolbar-dynamic` 核对源码） |
| 32 | `toolbar-expandable` | docs 示例（`app/docs/toolbar-expandable`） | 多 Tab 高度自适应展开工具面板 | Composer 附件与工具配置面板 | **Stage 2 候选**（需按 `app/docs/toolbar-expandable` 核对源码） |
| 33 | `transition-panel` | `transition-panel-card`, `transition-panel-tabs` (2) | Tab/步骤切换时内容区滑动与淡入过渡 | 右侧工作区 Tab、管理端设置页、向导面板 | **Stage 1 已原样引入** |

> 统计：**33** 个核心组件 · **92** 个 `.tsx` 官方演示变体（另含 `toolbar-dynamic`、`toolbar-expandable` 文档示例）。

---

## 三、11 个产品区域正向映射矩阵

| 优先级 | 产品区域 | 当前主要交互短板 | 正向匹配的官方组件组合 | 预期交互体验升级 |
|---|---|---|---|---|
| **P0** | **1. 对话欢迎页** | 静态标题与卡片堆叠，缺乏空间氛围与入口聚焦 | `Spotlight` + `TextEffect` + `TextRoll` + `AnimatedGroup` | 柔和主题环境光、有层次的问候文字入场、克制的推荐提问入场 |
| **P0** | **2. 主对话空间** | 滚动边缘生硬截断；状态切换突变 | `ProgressiveBlur` + `TextMorph` | 顶部/底部渐进模糊柔和收边；操作反馈文字自然形变 |
| **P0** | **3. 历史会话与侧边栏** | 悬停与选中态背景颜色瞬切，缺少连续性 | `AnimatedBackground` (`enableHover`) + `ProgressiveBlur` | 历史会话列表与主导航实现丝滑共享背景滑动 |
| **P0** | **4. 应用广场** | 卡片交互平面，点开详情缺少空间联系 | `Tilt` + `Spotlight` + `MorphingDialog` | 悬停轻量 3D 空间响应与柔光，点击从卡片原位变形展开详情 |
| **P0** | **5. 附件上传与预览** | 缩略图与大图预览割裂 | `MorphingDialog` + `AnimatedBackground` | 从附件缩略图连续变形展开预览弹窗 |
| **P0** | **6. 产物展示与预览** | 长内容滚动缺少边缘缓冲与阅读进度感知 | `MorphingDialog` + `ProgressiveBlur` + `ScrollProgress` | 原位展开大屏预览、顶部滚动进度与上下渐进遮罩 |
| **P1** | **7. 多 Agent 协作过程** | 步骤展开/状态文字切换依赖局部手写样式 | `Disclosure` + `TextMorph` + `BorderTrail` | 折叠高度协调、运行态/完成态平滑形变、真实运行节点流光 |
| **P1** | **8. 工具调用与执行状态** | 等待态与完成态过渡生硬，计数变化跳跃 | `TextShimmer` + `SlidingNumber` + `Disclosure` | 等待态柔和流光、计数滚动更新、详情统一折叠 |
| **P1** | **9. 输入框（Composer）** | 发送/停止按钮、模式切换缺乏物理连续性 | `TextMorph` + `AnimatedBackground` + (`ToolbarExpandable` 候选) | 提交/停止文字形变、输入模式共享背景切换 |
| **P1** | **10. 右侧工作区** | Tab（产物/执行记录/拓扑）切换时内容硬切 | `AnimatedBackground` + `TransitionPanel` | Tab 指示背景滑动 + 内容区方向性平滑过渡 |
| **P2** | **11. 管理端导航及配置界面** | 左侧导航与设置分组切换较生硬 | `AnimatedBackground` + `TransitionPanel` + `Disclosure` | 管理端统一连续导航与分层设置面板切换 |

---

## 四、Stage 2 实施路线图（严格约束）

1. **禁止修改上游源码**：业务层（L4/L5）通过组合与外部 `className`/props/Adapter 消费 `apps/frontend/src/components/ui/upstream/motion-primitives/*.tsx`，严禁改动这些文件。
2. **分批接入与视觉三对照**：
   - **Batch A（P0 核心视觉与空间连续性）**：应用广场（`Tilt` + `Spotlight` + `MorphingDialog`）、对话欢迎页（`Spotlight` + `TextEffect` + `TextRoll`）、历史会话与侧边栏（`AnimatedBackground`）、右侧工作区（`AnimatedBackground` + `TransitionPanel`）。
   - **Batch B（P0/P1 预览、滚动与状态）**：附件与产物预览（`MorphingDialog` + `ProgressiveBlur`）、输入框与协作状态（`TextMorph`）。
   - **Batch C（P2 管理端）**：管理端导航及配置面板（`AnimatedBackground` + `TransitionPanel`）。
3. **验收标准**：每一批落地均须以 Storybook 官方 Demo 为视觉基准，使用 Playwright 真实浏览器对照浅色/深色主题、键盘导航、`prefers-reduced-motion: reduce` 与零横向溢出。
