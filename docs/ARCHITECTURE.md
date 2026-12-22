# 系统架构与技术选型

基线：以本 PR 基线 `04691ae` 的仓库实现为参考；精确依赖版本以根 pnpm-lock.yaml 与各 package.json 为准。本页记录真实入口与约束，不把规划或依赖存在当作完整功能通过验收。

## 运行边界与事实归属

```text
用户端 Portal / 管理端 Studio (React)
  → NestJS REST / SSE（鉴权 + 业务服务）
  → PostgreSQL（应用、会话、消息、版本、Run、事件、人工任务、产物）
  → Workflow Interpreter + DBOS（持久化调度、步骤、挂起）
  → AgentAdapter / MainAgentAdapter → Workbench 或隔离 A2A Sandbox
```

用户主 Agent 与 Workflow 生命周期解耦。ConversationsService 处理消息、工具路由与异步唤醒；WorkflowToolAdapter 从发布 DSL 派生工具 schema，服务端校验再调用 RunsService；Run 到终态/人审可投递唤醒，不能靠进程内回调保证可靠。Provider 不拥有 Studio 业务写入权。执行事件/快照经共享 reducer 成为 Live/Replay 视图，历史回放绝不重调 Agent。

## 工程目录与依赖方向

| 目录 | 职责 / 实际入口 |
|---|---|
| [apps/frontend/src/pages](../apps/frontend/src/pages) | 路由、页面组合 |
| [features](../apps/frontend/src/features) | conversation、studio、runtime、sandbox、dashboard 领域功能；适配器与状态投影 |
| [components](../apps/frontend/src/components) | layout / composite / patterns / ui；上游原样源码在 ui/upstream；主题与动效 token 在 index.css、lib/motion.ts |
| [hooks](../apps/frontend/src/hooks)、[stores](../apps/frontend/src/stores) | 共用 hooks、局部 UI 状态；TanStack Query 管服务端缓存 |
| [apps/backend/src/modules](../apps/backend/src/modules) | Controller/Service、鉴权后的应用用例、会话、Run、人审、模型、附件 |
| [runtime](../apps/backend/src/runtime) | workflow-interpreter.ts、session-manager.service.ts、event-store.service.ts；通用 DSL 与持久化 |
| [adapters](../apps/backend/src/adapters) | A2A/Workbench/Sandbox 适配，provider-config.ts 禁止生产自动回退 |
| [db](../apps/backend/src/db) | Drizzle schema 与开发初始化；生产正式迁移 |
| [packages](../packages) | contracts、workflow-dsl、variable-engine、expression-engine、agent-protocol（同构 ESM，不依赖 apps） |
| [agent-test-service](../apps/agent-test-service) | 测试协议、模型/工具执行；经 HTTP/A2A 隔离 |
| [tests](../tests)、[scripts](../scripts)、[.github](../.github) | 测试、工程门禁、CI |

前端页面 → features → 共用组件/hooks/lib；基础 UI 不反向依赖业务。图形 nodes/edges 是 DSL 投影，统一领域命令写 DSL。后端 Controller 薄，业务权威为服务及运行时；通过 DI 组合具体 adapter，避免全仓机械分层和无价值 repository 包装。禁止 app 直接 import 另一 app。DB schema 唯一结构来源，事务短小，外部 I/O 不占长事务，版本分配需并发约束；DBOS system DB 不手改。

## 当前技术基线与整体复用

| 能力 | 已声明依赖/工程方案 | 边界 |
|---|---|---|
| Web 应用 | React 19、Vite 6、React Router 7、Tailwind 4、shadcn/ui + Radix、Lucide、Sonner | 管理端使用共享 AppShell；shadcn-admin 仅作为布局参考/候选，不宣称整个项目已引入 |
| Chat 子系统 | assistant-ui ^0.15.44、官方 Thread/ThreadList 模板、AI Elements、Streamdown | assistant-ui 独占通用聊天生命周期；AI Elements 局部 Trace/工具视觉；领域适配 |
| 动效 | Motion、Motion Primitives、语义 token | 局部状态反馈，不接管聊天架构 |
| 图/编辑 | React Flow、ELK、CodeMirror 6 | DSL 图投影、自动布局、指令/变量编辑 |
| 数据与表单 | TanStack Query/Table、Zustand、RHF、Zod | 单一数据源；客户端 UI state 与服务端缓存分离 |
| 文件 | PDF.js、SheetJS、Mammoth（后端）、Streamdown | 格式解析/预览与访问授权分离 |
| 后端/DB | Node >=24、NestJS 11/Express、Postgres、Drizzle、DBOS Transact 5.8、Pino | 模块化单体、tsc 编译、持久化步骤 |
| 领域契约 | Zod、Ajv、FEEL、A2A SDK | 不另建解析器/协议实现 |
| Agent | Workbench SDK/平台接口适配；独立测试服务 OpenAI Agents SDK 0.23.2 + OpenAI Node SDK | 真实平台能力需验证，不将测试 SDK 引入生产 |
| 工程 | pnpm 11.1.2、TypeScript、ESLint、Vitest、Playwright、Storybook、Docker Compose、Actions | 实际命令见 package.json；不将待评估工具当作已接入 |

## Chat 应用实际入口（ADR 0008）

- [ConversationWorkspace](../apps/frontend/src/features/conversation/ConversationWorkspace.tsx)：ExternalStoreRuntime + 官方 Thread，Welcome/AssistantMessage/ComposerExtra 插槽；附件 adapter 当前仍在 Workspace 中，勿声称已抽离为独立文件。
- [PortalShell](../apps/frontend/src/components/layout/PortalShell.tsx)：官方 ThreadList + [thread-list-adapter](../apps/frontend/src/features/conversation/adapters/thread-list-adapter.ts)，外部会话列表 runtime。不得建第二个可写历史列表。
- [message-adapter](../apps/frontend/src/features/conversation/adapters/message-adapter.ts) 与 [use-conversation-stream](../apps/frontend/src/features/conversation/runtime/use-conversation-stream.ts)：消息结构、SSE 事件、重连终态刷新。
- [MessageRows](../apps/frontend/src/features/conversation/MessageRows.tsx)：尚存领域 AssistantMessageRow；[TabbedSideWorkspace](../apps/frontend/src/features/conversation/TabbedSideWorkspace.tsx) 承载 Run 拓扑、产物、人审联动；不是第二套通用 Thread。旧 ComposerDock 已移除，用户消息及 Composer 由官方 Thread 渲染。
- 上游目录 [assistant-ui](../apps/frontend/src/components/ui/upstream/assistant-ui) 与 [asset-registry](design-system/asset-registry.json) 是受保护资产；具体浏览器功能等价、引用/预测、移动端与视觉等需实际 E2E/目视验证，挂载不等于验收通过。

当前代码和目标边界存在差距时在 Issue 追踪；Workbench 权限/真实远端能力、跨实例恢复与生产就绪不可从测试替代推断。
