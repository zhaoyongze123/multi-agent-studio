# L1 视觉与主题规范

Tailwind CSS v4 + CSS 语义变量是唯一视觉源。保持现有 --background、--foreground、--card、--border、--muted、--muted-foreground、--primary、--accent，补齐 focus、destructive、success、warning、running 等语义 token 时必须同时定义 light/dark 并映射 Tailwind。组件只消费语义 token，不使用硬编码色值或 border-black；图状态颜色也用语义 token。主题由 App Shell 统一管理。

| 项目 | 默认规则 |
|---|---|
| 字体 | 系统无衬线，代码/ID 仅诊断区用等宽；正文 14px，辅助 12px，页面标题 20–24px |
| 间距 | 4px 基准，常用 4/8/12/16/24/32px，空间由布局组件拥有 |
| 圆角 | 共享 token，小控件与卡片适度区分，禁止任意大圆角堆叠 |
| 边界 | 细语义边框优先，阴影用于真实浮层，不靠厚边框分隔 |
| 图标 | Lucide，图标按钮必须有可访问名称，常用 16/20px |
| 状态 | 颜色+文字/图标，不能只靠色彩；焦点清晰，文本对比满足 WCAG AA 目标 |
| 画布 | 背景/网格低对比；节点清楚显示名称、类型、端口及状态，避免过量装饰 |

暗黑主题、密集表格、画布缩放、文本溢出、窄窗口及键盘焦点须真实验收。禁止模板化卡片堆叠、无意义渐变和重复标题说明。动效见 [motion-system](motion-system.md)。具体 token 增补由实现 PR 与设计验收共同确认，而不是文档宣称已实现。

## 统一内容排版体系（Content Typography System）

所有 Markdown 内容统一通过唯一核心 `MarkdownContent`（`variant="chat" | "side-doc" | "fullscreen-doc"`）按阅读场景映射字号与行高，禁止页面各自重写排版规则：

| 元素 | Chat 正文（`chat`） | 侧边文档（`side-doc`） | 全屏文档（`fullscreen-doc`） |
| --- | --- | --- | --- |
| H1 | 22px | 22px | 28px |
| H2 | 19px | 19px | 23px |
| H3 | 17px | 17px | 19px |
| 正文 | 15px | 14px | 16px |
| 表格 | 14px | 13px | 14px |
| 正文行高 | 1.7 | 1.65 | 1.75 |
