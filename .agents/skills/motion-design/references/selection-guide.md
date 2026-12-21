# 交互意图 → 设计模式选择指南（Selection Guide）

在编写任何动效代码前，先根据**用户交互意图**定位对应设计模式，再查阅 [pattern-catalog.md](pattern-catalog.md) 获取完整参数与约束。

## 1. 交互意图映射表（优先复用 `src/components/patterns/` 运行时模式）

| 用户交互意图 | 优先考虑的设计模式 | 推荐实现（项目内：高层模式优先） | 备选 / 说明 |
|---|---|---|---|
| **多个同级选项切换**（导航、Tabs、模式开关） | Shared Element Transition | `AnimatedTabTrigger` / `AnimatedSegmentedTabs`（`patterns/AnimatedTabs`） | 单纯非 Tabs 导航项可用 `AnimatedBackgroundIndicator` (`MP-001`) |
| **紧凑控件扩展为全屏/大尺寸详情** | Morphing Transition（Dialog） | `MorphingDialog` (`MP-002`) | 如产物全屏预览；普通确认弹窗仍用 shadcn `Dialog` |
| **按钮/芯片原地展开轻量浮层** | Morphing Transition（Popover） | `MorphingPopover` (`MP-003`) | 如来源速览；常规下拉菜单仍用 shadcn `Popover` |
| **展开或收起辅助信息**（工具调用详情、思考过程） | Progressive Disclosure | `ExpandableSection`（`patterns/ExpandableSection`） | 底层基于 `Disclosure` (`MP-004`)；多组互斥可评估候选 `Accordion` (`MP-013`) |
| **内容区域互斥切换**（侧边工作区 Tab 内容、向导步骤） | Coordinated Content Transition | `AnimatedSegmentedTabs`（`patterns/AnimatedTabs`）或 `TransitionPanel` (`MP-005`) | 含不可卸载画布时直接用 `AnimatedTabTrigger` + CSS 显隐 |
| **多个元素依次出现**（欢迎页建议卡、空态入口） | Staggered Entrance | `AnimatedGroup` (`MP-006`) | 仅限首屏/空态，单次入场，不超过 6 个子项 |
| **欢迎页标题/引导语首次呈现** | Text Reveal | `TextEffect` (`MP-007`) | **禁止**用于流式 AI 回复正文（正文由 Streamdown 负责） |
| **异步任务等待 / 执行阶段 + 耗时反馈** | Indeterminate + Semantic + Value | `ProcessingStatusLine`（`patterns/ProcessingStatusLine`） | 组合 `TextMorph` + `TextShimmer` + `SlidingNumber`，`active=false` 立刻静止 |
| **长文档/产物阅读进度** | Scroll Reading Progress | `ScrollProgress` (`MP-011`) | 需传入局部滚动容器 `containerRef` |
| **运行中多 Agent 节点/工作区聚焦提示** | Active Agent Highlight | `BorderTrail` (`MP-012`) | **仅限** `running` / `isStreaming` 态，终态立即移除 |
| **滚动区域边缘截断提示** | Progressive Blur | `ProgressiveBlur` (`MP-020` 候选) | 可替代生硬遮罩，暂未引入，可先用 CSS 渐变 |
| **元素增加、删除、重排序** | Layout Transition | Motion 原生 `layout` + `AnimatePresence` + `MOTION_TRANSITION.layout` | 确保每项有稳定 `key`，避免 `index` 作 key |
| **多 Agent 并行协作编排** | Coordinated Group Motion | `AnimatedGroup` (`MP-006`) + SSE 状态驱动节点 | 必须由真实 `ExecutionEvent` 驱动，禁止定时器伪造 |

## 2. 何时**不应该**使用动效（Quick-Reject）

出现以下情况时，**直接跳过动效**（仅保留 instant 状态切换或 CSS `:hover` 语义色变化）：

1. **流式正文输出逐字加动画**：`Streamdown` 已处理流式 Markdown 渲染，叠加 `TextEffect` 会导致重排卡顿与文本选中闪烁。
2. **高密度数据表格行、日志流、审批列表**：频繁增删或滚动的表格行不做入场错峰，避免视觉疲劳与性能下降。
3. **按钮点击/表单提交的冗余位移动画**：仅使用 `.interactive-surface`（120ms 色值/微缩放反馈）与标准 loading 态。
4. **独立、非同级的跨区域操作**：没有空间关联的两个按钮之间不要强行加 `layoutId`。
5. **纯装饰性光效/3D 倾斜/磁性吸附**：`Spotlight`、`GlowEffect`、`Tilt`、`Magnetic` 等限制级模式严禁进入日常业务工作台。
