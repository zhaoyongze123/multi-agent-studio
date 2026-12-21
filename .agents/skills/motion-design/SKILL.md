---
name: motion-design
description: "Motion Design & Interaction Design Patterns skill for Multi-Agent Studio. Use when designing, implementing, refactoring, or reviewing any UI interaction, state transition, panel/dialog animation, or micro-interaction in apps/frontend. Works alongside official motion-animate and motion-docs skills."
---

# Multi-Agent Studio · Motion Design Skill

本 Skill 负责**产品审美、交互决策与工程资产复用**；通用 Motion API 与性能实现细节由官方 `motion-animate`、`motion-docs`、`motion-css-spring` Skill 及 `motion` MCP 服务负责。

| Skill | 职责边界 |
|---|---|
| `motion-animate` / `motion-docs`（官方 Motion AI Kit） | **如何实现**：正确的 `motion/react` API、CSS vs Motion 选型、合成器性能优化、文档检索 |
| `motion-design`（本项目） | **何时用、用什么模式、为什么**：企业 AI 工作台设计原则、33 个交互设计模式目录、场景映射、质量审查 |

## 强制设计决策流程（Pattern-First 8 步法）

任何涉及交互与动效的前端任务，必须按顺序执行：

1. **理解交互意图**：用户想完成什么操作（切换同级视图、展开详情、等待异步执行、定位状态变化）？
2. **诊断体验问题**：当前缺少什么反馈（空间不连续、状态跳变、层级不明、滚动截断）？
3. **查询场景映射表**：先读 [selection-guide.md](references/selection-guide.md)，将交互意图匹配到抽象设计模式。
4. **查询设计模式目录**：阅读 [pattern-catalog.md](references/pattern-catalog.md) 中对应模式卡片（`MP-001`–`MP-033`），核对适用/不适用边界与采纳状态：
   - **已采纳（推荐）**：优先直接复用 `apps/frontend/src/components/motion-primitives/` 已有实现或 `index.css` 语义类。
   - **候选**：仅在现有已采纳模式无法满足时评估引入，需记录来源与复用审查依据。
   - **限制使用**：严禁用于高密度表格、聊天消息流、审批列表或常规管理页。
5. **检查现有体系与运行时模式**：**优先复用** `apps/frontend/src/components/patterns/` 中的高层交互模式（`AnimatedTabTrigger`、`AnimatedSegmentedTabs`、`ExpandableSection`、`ProcessingStatusLine`），其次检查 `components/motion-primitives/`、`shadcn/ui`（Radix）、`assistant-ui` 与 CSS Tokens（`--motion-*`），禁止重复造轮子或无意义薄包装。
6. **使用统一参数实现**：所有时长、缓动、弹簧与错峰参数必须引用 `apps/frontend/src/lib/motion.ts` 或 `apps/frontend/src/index.css` 中的 Token，严禁硬编码魔数或色值。
7. **审查与真实浏览器验收**：按 [review-checklist.md](references/review-checklist.md) 自检，并在真实浏览器验证 Light/Dark、`prefers-reduced-motion: reduce`、键盘操作及快速连续操作可中断性。
8. **沉淀新资产**：若有通用复用价值的新模式通过验收，同步更新 `references/pattern-catalog.md`、`docs/design-system/asset-registry.json` 与 Storybook。

## 按需阅读索引

- **设计原则（Apple HIG / Carbon / M3 / Fluent 2 提炼）**：[references/design-principles.md](references/design-principles.md)
- **33 个完整交互设计模式卡片**：[references/pattern-catalog.md](references/pattern-catalog.md)
- **交互意图 → 模式映射与禁用场景**：[references/selection-guide.md](references/selection-guide.md)
- **动效设计与实现审查清单**：[references/review-checklist.md](references/review-checklist.md)
- **项目正式动效规范与 Token 表**：[../../../docs/design-system/motion-system.md](../../../docs/design-system/motion-system.md)

## 明确红线

- 禁止把简单的 `opacity` / `translate` / `scale` 当作所有交互问题的默认解法。
- 禁止为了体现“高级感”而在高频业务页面强行增加光效、漂浮、3D 倾斜等表现型动效。
- 禁止引入 `Magic UI` / `Animate UI` / `Aceternity UI` / `framer-motion` 到生产代码。
- 禁止用动画伪造后端 SSE 执行进度或 Agent 工具调用事件。
- 禁止对 `width` / `height` / `top` / `left` 进行逐帧补间；布局变化优先使用 Motion `layout` 或合成器属性（`transform`、`opacity`、`clipPath`）。
