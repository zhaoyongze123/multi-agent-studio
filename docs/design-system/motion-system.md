# Motion 与微交互工程规范

复用 CSS transitions/animations、Motion 和 Lucide，React Flow 自定义 Edge 仅负责业务状态映射；禁止自研动画引擎。统一 duration/easing token：快速反馈 100–150ms、面板/弹窗 180–240ms、复杂布局 240–320ms（目标值，按实际帧率调整）。

- Hover/focus/pressed、提交中、成功/失败、面板进入退出需统一语义；避免装饰性持续闪烁、无意义位移动画。
- 运行拓扑：queued、running、waiting_human、succeeded、failed、skipped/cancelled 由真实事件映射；只有真实活动节点/边允许持续流动。返工边可显示遍历次数，不能用动画虚构数据经过或 Agent 内部工具调用。
- 高频 token delta 合并或节流；节点按自身 ID 订阅，Inspector 按需订阅，动画优先 transform/opacity；不反复重建 React Flow 拓扑或触发整个 Shell 渲染。
- Respect prefers-reduced-motion：关闭非必要流动/位移，保留文字和静态状态；动画不得阻断操作。
- 验收：真实浏览器检查正常、并行、返工、等待、结束、断线、暗黑、减少动效；采样实际帧时间及重渲染证据，不以主观“丝滑”或固定 FPS 宣称通过。

微交互按 token → L2 状态控件/图标 → L3 业务复合 → 页面实际操作逐层复用。优先复用 OA 可迁移的状态按钮、复制反馈和图标模式，避免跨项目复制业务逻辑。
