# Motion 与微交互工程规范

复用 CSS transitions/animations、Motion 和 Lucide，React Flow 自定义 Edge 仅负责业务状态映射；禁止自研动画引擎。统一 duration/easing token：快速反馈 100–150ms、面板/弹窗 180–240ms、复杂布局 240–320ms（目标值，按实际帧率调整）。

- Hover/focus/pressed、提交中、成功/失败、面板进入退出需统一语义；避免装饰性持续闪烁、无意义位移动画。
- 运行拓扑：queued、running、waiting_human、succeeded、failed、skipped/cancelled 由真实事件映射；只有真实活动节点/边允许持续流动。返工边可显示遍历次数，不能用动画虚构数据经过或 Agent 内部工具调用。
- 高频 token delta 合并或节流；节点按自身 ID 订阅，Inspector 按需订阅，动画优先 transform/opacity；不反复重建 React Flow 拓扑或触发整个 Shell 渲染。
- Respect prefers-reduced-motion：关闭非必要流动/位移，保留文字和静态状态；动画不得阻断操作。
- 验收：真实浏览器检查正常、并行、返工、等待、结束、断线、暗黑、减少动效；采样实际帧时间及重渲染证据，不以主观“丝滑”或固定 FPS 宣称通过。

微交互按 token → L2 状态控件/图标 → L3 业务复合 → 页面实际操作逐层复用。优先复用 OA 可迁移的状态按钮、复制反馈和图标模式，避免跨项目复制业务逻辑。

## 企业级高频工作台动效收敛原则

- **Productive Motion 优先（参考 IBM Carbon Motion）**：高频生产力工具追求秒开与零阻断，**不引入 Brand Reveal / Rive / Three.js** 等表现性重动效；宿主品牌揭示职责在 Workbench 平台层。
- **零依赖复用策略**：可从 Animista、Motion Primitives、Animate UI、CSS Loaders、Pqoqubbw Icons 参考动效设计与交互模式；第三方动效组件唯一正式来源为 **Motion Primitives**（MIT 源码分发至 `apps/frontend/src/components/motion-primitives/`，复用已安装的 `motion` 引擎并全局挂载 `<MotionConfig reducedMotion="user">`），禁止混用 Magic UI / Animate UI / Aceternity UI。
- **选型优先级**：优先使用现有 CSS Tokens（`--motion-*`）→ 其次按需引入 `Motion Primitives`（统一替换色值为语义 Token）→ 最后才考虑自研。
- **首批接入组件（P0/P1）**：`text-shimmer`（思考/生成态流光提示）、`disclosure`（`ToolActivityGroup` 平滑折叠）、`transition-panel`（`TabbedSideWorkspace` 面板切换）、`animated-group`（空会话欢迎页提示卡入场）。
- **四层 Motion Patterns 架构**：
  1. **Motion Tokens**：`--motion-fast (120ms)`、`--motion-normal (200ms)`、`--motion-slow (280ms)`、`--ease-out-expo`（定义于 `apps/frontend/src/index.css`）。
  2. **Motion Primitives**：Fade / Slide / Collapse / Ambient Pulse / Icon Feedback 基础 CSS 原语。
  3. **Motion Patterns（4 处克制业务微动效）**：
     - **Chat Entrance**（`.chat-stage-enter`）：欢迎态 → 对话流 `200ms` 轻量淡入微移。
     - **Workspace Transition**（`.workspace-pane-enter`）：侧边工作区切 Tab `200ms` 平滑出现。
     - **Agent Activity**（`.agent-ambient-pulse`）：仅在 `isStreaming` / 运行态时轻度呼吸提示，终态立刻静止。
     - **Control Feedback**（`.interactive-surface`）：hover/active 轻量反馈与复制图标切换。
  4. **Motion Guidelines & Accessibility**：全部动效在 `prefers-reduced-motion: reduce` 下自动归零，不阻断用户操作。
