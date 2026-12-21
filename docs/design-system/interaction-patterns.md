# 交互设计模式规范（Pattern-First Interaction Specification）

本规范定义 Multi-Agent Studio 如何将外部交互模式沉淀为可复用、可审查、可验收的工程资产，避免 Agent 在没有模式依据的情况下临时手写 `opacity/translate/scale` 动画。

## 1. 模式生命周期（Pattern Lifecycle）

1. **Candidate（候选）**：已完成外部源码审计与适用边界评估，登记在 [pattern-catalog.md](../../.agents/skills/motion-design/references/pattern-catalog.md)，**尚未**拷贝源码进入 `apps/frontend/src/components/motion-primitives/`。
2. **Adopted（已采纳 / 推荐）**：因真实业务需求经复用审查引入 `apps/frontend/src/components/motion-primitives/`，已替换为语义 CSS Token，接入 [motion.ts](../../apps/frontend/src/lib/motion.ts)，并在 Storybook 拥有可交互示例。
3. **Restricted（限制使用）**：仅限独立欢迎页/品牌入口/媒体对比等低频展示场景，**严禁**用于高密度表格、审批列表、表单或聊天消息流。
4. **Deprecated（已淘汰）**：被 `assistant-ui`、`shadcn/ui` 原生能力或更优模式替代，必须按 `reuse-policy.md` 从源码树移除。

## 2. 模式毕业标准（Candidate → Adopted）

候选模式进入 `apps/frontend/src/components/motion-primitives/` 前，必须同时满足：
- **真实业务消费方**：至少有一个明确页面或复合组件消费，禁止“为了展示而预装”。
- **能力边界不冲突**：不与 [capability-ownership.json](capability-ownership.json) 中的 `shadcn/ui`（Radix Dialog/Popover/Tabs）或 `assistant-ui`（Thread/Composer/Scroll）重复拥有同一交互生命周期。
- **Token 与无障碍达标**：无硬编码色值（通过 `pnpm lint:design`），受 `<MotionConfig reducedMotion="user">` 约束且可被用户随时打断。
- **资产与展示同步**：同步更新 [asset-registry.json](asset-registry.json)、[pattern-catalog.md](../../.agents/skills/motion-design/references/pattern-catalog.md) 与 `motion-primitives.stories.tsx`。

## 3. 已落地的运行时高层模式（`apps/frontend/src/components/patterns/`）

- `AnimatedTabTrigger` / `AnimatedSegmentedTabs`（[AnimatedTabs.tsx](../../apps/frontend/src/components/patterns/AnimatedTabs.tsx)）：组合 shadcn `Tabs` + `AnimatedBackgroundIndicator` (`MP-001`) + `TransitionPanel` (`MP-005`)，已应用于 `TabbedSideWorkspace`。
- `ExpandableSection`（[ExpandableSection.tsx](../../apps/frontend/src/components/patterns/ExpandableSection.tsx)）：组合无障碍触发器 + `Disclosure` (`MP-004`) + `MOTION_TRANSITION.disclosure`，已应用于 `ToolCallCard` (`inline`)。
- `ProcessingStatusLine`（[ProcessingStatusLine.tsx](../../apps/frontend/src/components/patterns/ProcessingStatusLine.tsx)）：组合 `TextMorph` (`MP-009`) + `TextShimmer` (`MP-008`) + `SlidingNumber` (`MP-010`)，已应用于 `MessageRows`。
- **第三阶段产品体验升级复用扩展**：
  - `AppSidebar`（[AppSidebar.tsx](../../apps/frontend/src/components/layout/AppSidebar.tsx)）：接入 `AnimatedBackgroundIndicator` (`MP-001`) 与 `SlidingNumber` (`MP-010`) + `MOTION_TRANSITION.layout`，建立全站主导航空间连续性。
  - `ComposerDock`（[ComposerDock.tsx](../../apps/frontend/src/features/conversation/ComposerDock.tsx)）：`active-workflow-bar` 接入 `AnimatePresence` + `MOTION_VARIANTS.fadeSlideUp` + `TextShimmer` (`MP-008`)，全量对齐 `MOTION_TRANSITION`。
  - `StudioToolbar`（[StudioToolbar.tsx](../../apps/frontend/src/features/studio/StudioToolbar.tsx)）与 `StudioPage`（[StudioPage.tsx](../../apps/frontend/src/pages/StudioPage.tsx)）：接入 `TextMorph` (`MP-009`) 状态切换、`AnimatePresence` 状态消息与 `workspace-pane-enter` 检查器入场。
  - `AppsPortalPage`（[AppsPortalPage.tsx](../../apps/frontend/src/pages/AppsPortalPage.tsx)）：对齐 `MOTION_STAGGER.normal` 与 `.interactive-surface` 卡片悬停反馈。

## 4. 工程入口索引

- **设计决策工作流**：[motion-design/SKILL.md](../../.agents/skills/motion-design/SKILL.md)
- **交互意图 → 模式映射**：[selection-guide.md](../../.agents/skills/motion-design/references/selection-guide.md)
- **33 个完整模式卡片**：[pattern-catalog.md](../../.agents/skills/motion-design/references/pattern-catalog.md)
- **动效实现审查清单**：[review-checklist.md](../../.agents/skills/motion-design/references/review-checklist.md)
- **Storybook 五层演练场**：Foundations（[motion.stories.tsx](../../apps/frontend/src/lib/motion.stories.tsx)）、Motion Primitives（[motion-primitives.stories.tsx](../../apps/frontend/src/components/motion-primitives/motion-primitives.stories.tsx)）、Interaction Patterns（[interaction-patterns.stories.tsx](../../apps/frontend/src/components/patterns/interaction-patterns.stories.tsx)）、Product Patterns（[product-patterns.stories.tsx](../../apps/frontend/src/features/conversation/product-patterns.stories.tsx)）
