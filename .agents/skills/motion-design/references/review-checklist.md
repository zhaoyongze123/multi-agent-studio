# 动效设计与实现审查清单（Review Checklist）

在提交 PR 或完成前端交互自检前，逐项核对以下门禁：

## 1. 设计意图与克制（Apple HIG + IBM Carbon）
- [ ] **目的明确**：每个动效都能明确对应“空间连续性 / 状态因果 / 渐进披露 / 实时反馈”之一，而非纯装饰。
- [ ] **Productive 优先**：高频操作区域（对话流、Composer、列表、表单、节点配置）未使用大位移、高回弹或持续闪烁动效。
- [ ] **零阻断**：用户可以在动画未结束时随时点击、切换、输入或关闭，不被动画锁死。

## 2. 模式与资产复用（Pattern-First）
- [ ] **优先复用**：已优先检查 `apps/frontend/src/components/motion-primitives/`、`shadcn/ui`（Radix）与 `assistant-ui`。
- [ ] **边界清晰**：未引入 `Magic UI` / `Animate UI` / `Aceternity UI` 或 `framer-motion`；所有导入均来自 `motion/react`。
- [ ] **禁止滥用限制级模式**：高密度管理页/聊天消息流中未出现 `Spotlight`、`Tilt`、`Magnetic`、`GlowEffect`、`Cursor` 等表现型动效。

## 3. 参数与 Token 一致性
- [ ] **使用统一 Token**：JS 动效参数引用 `apps/frontend/src/lib/motion.ts`（`MOTION_DURATION` / `MOTION_EASE` / `MOTION_SPRING` / `MOTION_TRANSITION`），CSS 过渡引用 `--motion-fast` / `--motion-normal` / `--motion-slow` / `--ease-out-expo`。
- [ ] **无硬编码色值**：未在组件中硬编码 `#hex` 或 `rgb()`/`rgba()`（`pnpm lint:design` 零告警、零新增豁免）。

## 4. 真实状态与流式完整性
- [ ] **SSE 真实驱动**：运行态呼吸/流光（如 `TextShimmer`、`BorderTrail`）仅在真实 `running` / `isStreaming` 态激活，终态立即静止或卸载。
- [ ] **不破坏流式 Markdown 与选中**：未使用 `TextEffect` 包裹流式正文，未影响文本复制、划选引用（SelectionToolbar）与滚动贴底。

## 5. 性能约束
- [ ] **合成器属性优先**：动画属性仅限 `transform`（`x`/`y`/`scale`/`rotate`）、`opacity`、`clipPath`、`filter` 或 Motion `layout`；未对 `width`/`height`/`top`/`left` 做逐帧补间。
- [ ] **高频更新用 MotionValue**：滚动/指针/连续数值映射使用 `MotionValue`、`useSpring`、`useTransform`，未在高频回调中触发 React `setState`。
- [ ] **列表稳定 Key**：`AnimatePresence` 与 `layout` 列表项使用稳定业务 ID 作为 `key`，未使用数组下标。

## 6. 无障碍与键盘操作
- [ ] **Reduced Motion**：受 `<MotionConfig reducedMotion="user">` 覆盖；自定义 CSS `@keyframes` 已在 `@media (prefers-reduced-motion: reduce)` 中停用，且停用后文字/状态图标依然完整可读。
- [ ] **键盘与焦点**：`Enter` / `Space` / `Escape` / `Tab` 焦点移动在动画过程中与结束后均正常，Morphing Dialog/Popover 关闭后焦点行为可预期。

## 7. 浏览器真实验收
- [ ] 已在 Storybook 或真实应用页面验证：`1440x900` Light 与 `1024x768` Dark、快速连续点击打断、减少动效模式。
