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
| [apps/frontend/src/applications](../apps/frontend/src/applications) | 完整应用层（chat：基于 assistant-ui 的 ChatApplication、ChatRuntimeProvider、适配器、Portal 页面与 route-loaders；admin：基于 satnaing/shadcn-admin@de00d9a + TanStack Router 的 router.tsx、upstream 宿主壳、唯一 Route Manifest、导航派生与权限守卫） |
| [apps/frontend/src/features](../apps/frontend/src/features) | 业务模块（页面组装、api、queries、schema、adapters、components） |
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
| Web 应用 | React 19、Vite 6、React Router 7、Tailwind 4、shadcn/ui + Radix、Lucide、Sonner | 管理端移植 shadcn-admin（MIT）应用壳与页面组织模式，唯一入口 `applications/admin`；保留 React Router 7 与真实后端接口，不引入示例数据 |
| Chat 子系统 | assistant-ui ^0.15.45、官方 Thread/ThreadList 模板、AI Elements、Streamdown | assistant-ui 独占通用聊天生命周期；AI Elements 局部 Trace/工具视觉；领域适配；上游锁定与插槽基准见 [assistant-ui 治理](upstream/assistant-ui/SOURCE.md) |
| 动效 | Motion、Motion Primitives、语义 token | 局部状态反馈，不接管聊天架构 |
| 图/编辑 | React Flow、ELK、CodeMirror 6 | DSL 图投影、自动布局、指令/变量编辑 |
| 数据与表单 | TanStack Query/Table、Zustand、RHF、Zod | 单一数据源；客户端 UI state 与服务端缓存分离 |
| 文件 | PDF.js、SheetJS、Mammoth（后端）、Streamdown | 格式解析/预览与访问授权分离 |
| 后端/DB | Node >=24、NestJS 11/Express、Postgres、Drizzle、DBOS Transact 5.8、Pino | 模块化单体、tsc 编译、持久化步骤 |
| 领域契约 | Zod、Ajv、FEEL、A2A SDK | 不另建解析器/协议实现 |
| Agent | Workbench SDK/平台接口适配；独立测试服务 OpenAI Agents SDK 0.23.2 + OpenAI Node SDK | 真实平台能力需验证，不将测试 SDK 引入生产 |
| 工程 | pnpm 11.1.2、TypeScript、ESLint、Vitest、Playwright、Storybook、Docker Compose、Actions | 实际命令见 package.json；不将待评估工具当作已接入 |

## Chat 应用实际入口（ADR 0008）

- [StudioRuntimeAssembly](../apps/frontend/src/applications/chat/runtime/StudioRuntimeAssembly.tsx)：全前端唯一的共享 Runtime 装配入口（封装 `useExternalStoreRuntime` 与 `AssistantRuntimeProvider`）；正式 Chat 与 Sandbox Playground 均经此装配，各自保留领域 Adapter、后端 API/SSE 与独立消息数据。
- [ChatRuntimeProvider](../apps/frontend/src/applications/chat/runtime/ChatRuntimeProvider.tsx)：正式应用对话 Provider，在 [PortalShell](../apps/frontend/src/components/layout/PortalShell.tsx) 统一包裹侧边栏官方 `ThreadList` 与主聊天区；Playground 独立调试会话通过同一装配入口接入，不共享可写会话状态。
- [ChatApplication](../apps/frontend/src/applications/chat/ChatApplication.tsx) 与 [StudioOfficialThread](../apps/frontend/src/applications/chat/upstream/StudioOfficialThread.tsx)：基于 `@assistant-ui/react` 官方 `thread.aui.tsx` 派生（`PATCH[1..4]`）的聊天应用基座；侧边工作区 [TabbedSideWorkspace](../apps/frontend/src/features/conversation/TabbedSideWorkspace.tsx) 按具体 Run 按需打开，承载拓扑、产物与人审联动。
- [adapters](../apps/frontend/src/applications/chat/runtime/adapters)：包含有序结构化 [message-adapter](../apps/frontend/src/applications/chat/runtime/adapters/message-adapter.ts)（严格保留后端 `parts[]` 原顺序，展示与 `copy-text.ts` 独立投影）、[thread-adapter](../apps/frontend/src/applications/chat/runtime/adapters/thread-adapter.ts)、[attachment-adapter](../apps/frontend/src/applications/chat/runtime/adapters/attachment-adapter.ts)、[command-adapter](../apps/frontend/src/applications/chat/runtime/adapters/command-adapter.ts) 与 [event-projector](../apps/frontend/src/applications/chat/runtime/adapters/event-projector.ts)。
- [StudioAssistantMessage](../apps/frontend/src/applications/chat/extensions/message/StudioAssistantMessage.tsx) 与 [StudioUserMessage](../apps/frontend/src/applications/chat/extensions/message/StudioUserMessage.tsx)：通过官方 `MessagePrimitive.Parts`（`Text` / `tools` / `data`）按原序挂载领域扩展，不再整体替换 `AssistantMessage`。
- 上游目录 [assistant-ui](../apps/frontend/src/components/ui/upstream/assistant-ui) 与 [asset-registry](design-system/asset-registry.json) 是受保护资产，严禁直接修改。

## 管理端应用入口（ADR 0012）

- [router.tsx](../apps/frontend/src/applications/admin/router.tsx) 与 [authenticated-layout.tsx](../apps/frontend/src/applications/admin/upstream/components/layout/authenticated-layout.tsx)：管理端完整应用宿主唯一归属，直接运行锁定版 `satnaing/shadcn-admin@de00d9a`（`v2.2.1`）应用壳（`ThemeProvider`、`SearchProvider`、`LayoutProvider`、`AppSidebar`、`Header`、`Search`、`ThemeSwitch`）与原生 `@tanstack/react-router`。
- [route-manifest](../apps/frontend/src/applications/admin/route-manifest.ts)：管理端唯一路由清单，派生路由注册、侧栏菜单、顶栏面包屑、权限级别（studio / admin / sandbox）、懒加载组件与悬停预加载；新增页面只改此文件。
- [navigation](../apps/frontend/src/applications/admin/navigation.ts)：路由匹配、面包屑解析、导航分组过滤与预加载缓存；[AdminRouteGuard](../apps/frontend/src/applications/admin/routes/AdminRouteGuard.tsx) 按清单声明的权限执行管理员角色与 Sandbox 服务端能力校验。
- [App.tsx](../apps/frontend/src/App.tsx) 采用双宿主同源分区装配：用户端 Portal（`/apps*`，冻结 React Router 7 + `PortalShell` + assistant-ui）与管理端 Admin（`AdminRouterHost` + 清单派生 TanStack Router 路由）；跨子应用跳转使用同源 `<a href>`。
- 现有路径保持兼容（含 `/sandbox` → `/sandbox/agents` 重定向），彻底剔除上游 `@faker-js/faker`、示例用户与假动作。
- 标准资源管理页面基准：[features/users](../apps/frontend/src/features/users)（`index.tsx` 页面组装、`api.ts`、`queries.ts`、`schema.ts`、`adapters.ts`、`components/`），采用 React Hook Form + Zod（`@hookform/resolvers`）与 TanStack Query Mutation，作为后续应用、Agent、模型等资源页面拆分的参照实现。
- 通用数据表格：[DataTable](../apps/frontend/src/components/composite/DataTable.tsx) 统一承载 TanStack Table 状态；客户端模式默认将筛选/排序/分页同步到 URL（`dt_*` 参数，可用 `urlStateKey` / `syncUrl` 调整），并支持 `serverPagination` 服务端分页模式；移动端卡片视图支持键盘操作与最小触控尺寸的行操作按钮。
- 巨型页面已按业务域拆分为独立 feature 模块：[features/applications](../apps/frontend/src/features/applications)（编辑器状态、表格、版本管理与 5 个 Tab 表单，保存与发布的 payload 组装统一由 adapters 收敛）、[features/models](../apps/frontend/src/features/models)、[features/agents](../apps/frontend/src/features/agents)、[features/sandbox/agents](../apps/frontend/src/features/sandbox/agents)、[features/sandbox/models](../apps/frontend/src/features/sandbox/models)、[features/sandbox/skills](../apps/frontend/src/features/sandbox/skills)；页面入口只负责组装，旧 `pages/` 单文件实现已删除。
- 专业工作区统一布局：[features/studio](../apps/frontend/src/features/studio)（流程设计器）、[features/workspace](../apps/frontend/src/features/workspace)（流程测试台）、[features/executions](../apps/frontend/src/features/executions)（执行中心列表 + 实时监控 + 历史回放）、[features/sandbox/playground](../apps/frontend/src/features/sandbox/playground)（Agent Playground）均归属独立业务模块并复用 [WorkspaceLayout](../apps/frontend/src/components/layout/WorkspaceLayout.tsx)（可选 toolbar + `min-h-0 flex` 多栏独立滚动）；执行列表使用 ContentLayout + DataTable。
- 页面目录已收敛：管理端剩余页面迁移至 [features/workflows](../apps/frontend/src/features/workflows)、[features/human-tasks](../apps/frontend/src/features/human-tasks)、[features/settings](../apps/frontend/src/features/settings)、[features/dashboard](../apps/frontend/src/features/dashboard)；用户端 Portal 页面与路由加载器归属 [applications/chat/pages](../apps/frontend/src/applications/chat/pages) 与 [applications/chat/route-loaders.ts](../apps/frontend/src/applications/chat/route-loaders.ts)，旧 `pages/` 与 `lib/route-loaders.ts` 已删除。

## Native 资产与 Provider 边界（ADR 0011）

- 入口保持独立：Agent 目录（`/agents`）只读发现当前 Provider 的 Agent（Native / Workbench / A2A / Sandbox 缓存）；`/sandbox/agents`、`/sandbox/models`、`/sandbox/skills`、`/sandbox/connectors` 管理可编辑资产；`/models` 为模型 Provider / 定义中心，与 Sandbox 运行模型配置分属不同后端契约。
- 后端契约核查：Native 系统资产通过 `/api/sandbox/*` 与 `/api/agents/native` 以 `assetKind: "system"` 安装，与用户资产共用 Sandbox 管理 API；`GET /api/agents` 按 Provider 模式返回 Workbench 或 Sandbox（Native / 缓存）只读发现结果。后端统一资产管理契约就绪前不合并入口、不伪造统一接口。
- 管理端对系统内置资产展示「系统内置」标识并禁用编辑/删除（后端同时强制拒绝删除）；系统设置页只展示真实连接状态与运行信息，不承载工程实现说明。

当前代码和目标边界存在差距时在 Issue 追踪；Workbench 权限/真实远端能力、跨实例恢复与生产就绪不可从测试替代推断。
