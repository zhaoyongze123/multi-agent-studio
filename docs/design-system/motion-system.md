# Motion 与微交互工程规范

本规范定义 Multi-Agent Studio 的正式动效设计语言、五层知识体系、统一 Token 与工程接入边界。开发与审查任何交互动效前，请同步加载项目 Skill：[motion-design](../../.agents/skills/motion-design/SKILL.md) 与官方 Skill：[motion-animate](../../.agents/skills/motion-animate/SKILL.md)、[motion-docs](../../.agents/skills/motion-docs/SKILL.md)。

## 1. 五层动效与交互知识体系

| 知识层次 | 职责 | 权威来源 | 仓库落地点 |
|---|---|---|---|
| **L1 设计原则** | 为什么需要动效、何时克制不用 | Apple HIG · Motion、Material Design 3 | [design-principles.md](../../.agents/skills/motion-design/references/design-principles.md) |
| **L2 动效设计语言** | 时长、缓动、弹簧、空间连续性、编排 | IBM Carbon · Motion、Fluent 2 | 本文档 Token 表 & [motion.ts](../../apps/frontend/src/lib/motion.ts) |
| **L3 交互设计模式** | 业务无关的高级交互模式卡片（33 个）与全量能力正向映射 | Motion Primitives（唯一正式源码来源，`components/ui/upstream/motion-primitives/`）、Animate UI / Motion Examples（仅设计参考） | [motion-primitives-capability-audit.md](motion-primitives-capability-audit.md)、[interaction-patterns.md](interaction-patterns.md) & [pattern-catalog.md](../../.agents/skills/motion-design/references/pattern-catalog.md) |
| **L4 底层工程能力** | `motion/react` API、合成器性能、`MotionValue` | Motion 官方文档 & Motion AI Kit（免费 Skill + 文档 MCP） | [motion-animate](../../.agents/skills/motion-animate/SKILL.md) & `https://mcp.motion.dev` |
| **L5 工程资产管理** | 资产登记、Storybook 演练场、门禁审查 | Storybook、`asset-registry.json`、`review-checklist.md` | [asset-registry.json](asset-registry.json) & `motion-primitives.stories.tsx` |

## 2. 外部设计知识来源清单

| 来源 | 优先级 | 许可 / 免费层级 | 版本 / 记录点 | 使用边界 |
|---|---|---|---|---|
| **Apple HIG · Motion** (`https://developer.apple.com/design/human-interface-guidelines/motion`) | P0 | 公开官方文档 | 2026-12 核验 | 吸收有目的、空间连续性、可中断与克制原则 |
| **IBM Carbon · Motion** (`https://www.carbondesignsystem.com/building-blocks/foundations/motion/overview`) | P0 | 公开官方文档 | 2026-12 核验 | 确立 Productive Motion 为默认、Expressive 严格受限 |
| **Material Design 3 · Motion** (`https://m3.material.io/styles/motion/overview`) | P0 | 公开官方文档 | 2026-12 核验 | 吸收弹簧/缓动/时长层级，不照搬 M3 视觉风格 |
| **Microsoft Fluent 2** (`https://fluent2.microsoft.design/`) | P1 | 公开官方文档 | 2026-12 核验 | 参考复杂工作台密度与状态一致性 |
| **Motion Primitives** (`https://github.com/ibelick/motion-primitives`) | P0 | MIT 开源 | `commit 120f64f6ca` | 唯一第三方动效组件源码来源（已采纳 12 个） |
| **Motion AI Kit** (`https://github.com/motiondivision/ai-kit`) | P0 | MIT（Skill）+ 免费 MCP | `commit 293de53a12` | 使用免费 `motion-animate`/`motion-docs`/`motion-css-spring` 及 `https://mcp.motion.dev`；**不采购付费 Motion+** |
| **Animate UI / Motion Examples / Magic UI / Animations on the Web** | 参考 | 公开文档/案例 | 2026-12 | 仅作交互原理与审美参考，**禁止引入运行时代码** |

## 3. 统一动效设计参数（CSS ↔ JS 1:1 对齐）

CSS 变量定义于 [index.css](../../apps/frontend/src/index.css)，可执行 JS Token 定义于 [motion.ts](../../apps/frontend/src/lib/motion.ts)。

| 语义层级 | CSS Token | JS Token (`lib/motion.ts`) | 参数值 | 典型适用场景 |
|---|---|---|---|---|
| **即时 / 降级** | `0.01ms`（reduced-motion） | `MOTION_DURATION.instant` / `MOTION_TRANSITION.instant` | `0s` | `prefers-reduced-motion` 降级、即时状态切换 |
| **快速反馈** | `--motion-fast` | `MOTION_DURATION.fast` / `MOTION_TRANSITION.fast` | `120ms` (`0.12s`) | Hover/Active、Tooltip、复制图标切换、退出动画 |
| **常规过渡** | `--motion-normal` | `MOTION_DURATION.normal` / `MOTION_TRANSITION.normal` | `200ms` (`0.2s`) | 消息入场、工作区 Tab 切换、`Disclosure`、`TransitionPanel` |
| **复杂布局** | `--motion-slow` | `MOTION_DURATION.slow` / `MOTION_TRANSITION.slow` | `280ms` (`0.28s`) | 复杂抽屉、长内容形态展开 |
| **指数减速** | `--ease-out-expo` | `MOTION_EASE.outExpo` | `[0.16, 1, 0.3, 1]` | Productive 工作台默认入场与切换曲线 |
| **克制弹簧** | — | `MOTION_SPRING.snappy` / `morph` / `pointer` | `bounce: 0.08–0.12` | `AnimatedBackground` (`layoutId`)、`MorphingDialog`、`ScrollProgress` |
| **错峰间隔** | — | `MOTION_STAGGER.tight/normal/relaxed` | `0.03s / 0.05s / 0.08s` | `AnimatedGroup` 欢迎页提示卡（≤ 6 项） |

## 4. 企业级高频工作台动效收敛原则与工程红线

- **Productive Motion 优先（IBM Carbon）**：高频生产力工具追求秒开与零阻断，**不引入 Brand Reveal / Rive / Three.js** 等表现性重动效；宿主品牌揭示职责在 Workbench 平台层。
- **唯一源码策略**：第三方动效组件唯一正式来源为 **Motion Primitives**（MIT 源码分发至 `apps/frontend/src/components/motion-primitives/`，复用 `motion@12.9.2` 并全局挂载 `<MotionConfig reducedMotion="user">`），禁止混用 Magic UI / Animate UI / Aceternity UI 或 `framer-motion`。
- **真实运行态驱动**：运行拓扑（`queued`、`running`、`waiting_human`、`succeeded`、`failed`、`skipped`、`cancelled`）由后端 SSE `execution_events` 真实事件映射；只有真实活动节点/边允许持续流动或呼吸（`TextShimmer`、`BorderTrail`），终态立刻静止。禁止用动画或 `setTimeout` 伪造执行进度。
- **高频状态与性能**：高频 token delta 合并或节流；滚动/指针/连续数值使用 `MotionValue` + `useSpring` + `useTransform`；动画仅限 `transform`、`opacity`、`clipPath`、`filter` 或 Motion `layout`，禁止逐帧补间 `width`/`height`/`top`/`left`。
- **无障碍（`prefers-reduced-motion`）**：全局 `<MotionConfig reducedMotion="user">` 与 `index.css` `@media (prefers-reduced-motion: reduce)` 协同生效，关闭非必要流动/位移，保留完整文字与静态状态；动画不得阻断操作。

## 5. 官方 Motion AI Kit 接入配置（免费版）

- **本地 Skill**：已安装至 `.agents/skills/motion-animate/`、`.agents/skills/motion-docs/`、`.agents/skills/motion-css-spring/`。
- **Hosted Documentation MCP**：免费只读端点 `https://mcp.motion.dev`（Streamable HTTP，无需 API Key，不含付费 Motion+）。如需为新环境重新配置 Codex/Agent，可运行官方安装命令 `npx motion-ai`（禁止使用 `--plus`）。
- **验收**：真实浏览器检查正常、并行、返工、等待、结束、断线、暗黑（`1024x768 Dark`）、减少动效（`prefers-reduced-motion: reduce`）及快速连点可中断性。
