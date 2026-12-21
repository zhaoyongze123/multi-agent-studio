# Chat Workspace 设计工程契约（Chat UX Contract）

> 本契约吸收 OpenAI Apps SDK UI（Minimal Chrome / Display Modes）与 Anthropic Claude UI / Artifacts（Single Closed Border / 60-30-10 / ACI Business-First）设计思想，并固化为 `pnpm lint:design` 静态门禁与 Playwright 结构断言。

## 1. 四类问题诊断法

| 类型 | 本质 | 典型反模式 | 根治层 |
| --- | --- | --- | --- |
| **A 类 · 信息架构与归属（IA / Ownership）** | 放错位置或同一功能到处重复挂入口 | 推荐追问固定在输入框上方；「执行拓扑」在消息头/输入框/结果卡/协作卡重复挂载；文件预览重复渲染标题栏 | 单一归属表 + `lint:design` 静态门禁 |
| **B 类 · 控件语法（Control Grammar）** | 用传统后台表单重控件做对话交互 | 顶栏带框文字按钮与左侧纯图标不对称；输入框常驻 `Enter 发送 · Shift+Enter 换行` 和「添加附件」文字；消息底栏平铺 6 个文字按钮 | 极简控件语法：通用动作统一 `IconActionButton` / 纯图标 + Tooltip，低频动作收进 `···` |
| **C 类 · 视觉层级（Surface & Border）** | 多边框套娃、灰白一片、缺乏主次 | 文件预览多层嵌套卡片；三区相似灰底重切割线；刺眼黄色粗框 | 60-30-10 表面阶梯 + 单一闭合边框 + Document-native 预览 |
| **D 类 · 状态与内容卫生（Domain Hygiene）** | 把内部技术实现或矛盾状态直接暴露给业务用户 | 正文露出 `(runId: run_xxx)`；消息头挂 `异步结果汇报`；节点列表露 `nd_*`；截断 Markdown 表格分隔符 `--` 进推荐追问 | Projection 层清洗 + 后端提示词/格式化隔离 |

## 2. 五条设计铁律

1. **Minimal Chrome（极简界面壳层）**：对话界面内容永远是主角。顶栏开关、输入框附件/发送、消息底栏高频动作一律采用 **Icon-only + Tooltip**，禁止在输入框常驻教程式快捷键文案。
2. **Strict Surface Ownership（严格表面归属）**：
   - **执行拓扑**：只归属多 Agent 协作卡（`AgentReportCard`）与右侧工作区执行记录列表（`RunRecordsPanel`），禁止在普通消息头（`MessageRows`）、输入框（`ComposerDock`）或业务结果对象弹层（`BusinessResultCard`）重复挂载。
   - **推荐追问**：属于对话流的一部分，只紧跟在**最新一条有效助手消息下方**（`MessageRows` 内部），随对话流滚动，绝不固定贴在 `ComposerDock` 上方。
   - **文档/表格/画布阅读**：归属右侧 `TabbedSideWorkspace` 或全屏覆盖层。
3. **Single Closed Border & Document-native（单一闭合边框）**：嵌入 `ArtifactViewer` / `AttachmentPreviewPane` 的 `FilePreviewRenderer` 必须开启 `hideHeader`，整个阅读区仅保留一行极简资源工具栏，下方直接铺开正文，禁止卡片套卡片。
4. **Business-First Presentation（业务呈现与技术隔离）**：终端用户 Chat 界面禁止直接暴露 `runId`、`nd_*`、`异步结果汇报`、原始 Markdown 表格分隔线 `--`。
5. **Design System as Executable Code（规范即门禁）**：所有核心归属与极简壳层约束由 `apps/frontend/scripts/check-design-system.mjs`（`pnpm lint:design`）与 `tests/e2e/chat-ux-audit.spec.ts` 自动拦截。
