# Frontend

继承 [根规则](../../AGENTS.md)。**所有前端任务修改前必须主动读取并执行 [前端 SOP](../../docs/FRONTEND_WORKFLOW.md)。UI 任务必须加载锁定的 [官方 shadcn Skill](../../.agents/skills/shadcn/SKILL.md)，使用官方 CLI/Registry 获取上下文、检索和安装；禁止手写/改写已有通用 UI、截图复刻及绕过资产保护。** 修改前按任务读取 [设计](../../docs/DESIGN.md)、[架构](../../docs/ARCHITECTURE.md)、[开发规范](../../docs/DEVELOPMENT.md) 与 [能力归属](../../docs/design-system/capability-ownership.json)，并按需加载 `.agents/skills/` 中的 `assistant-ui*`、`shadcn`、`shadcn-admin`、`adapter-design`、`upstream-integration`、`product-acceptance`、`code-cleanup`、`motion-design`。

- **唯一 Chat Runtime**：`assistant-ui` 独占聊天应用基座与唯一 `AssistantRuntimeProvider`（`ExternalStoreRuntime`），通过从官方 `thread.aui.tsx` 受控派生的 `StudioOfficialThread.tsx`（`PATCH[1..4]`）统一包裹 `ThreadList`、`Thread`、`Composer`、`UserMessage` 与 `AssistantMessage`；禁止双 Runtime、重复 `ThreadPrimitive.Root` 或在 `Text` 插槽中整体替换官方消息渲染；`shadcn` 官方 Skill 的 `rules/chat.md` 在本仓 Chat/Playground 场景不生效。
- **六大薄 Adapter**：`MessageAdapter`（保持原始分片顺序、展示与复制投影分离）、`ThreadAdapter`、`AttachmentAdapter`、`CommandAdapter`、`EventProjector`、`RunAdapter`。聊天回合取消与后台 Workflow Run 生命周期严格解耦。
- **管理端应用架构**：遵循 [ADR 0012](../../docs/adr/0012-admin-full-app-host-migration.md) 双宿主同源分区架构——`/apps*` Chat 门户独占 React Router 7 + `assistant-ui`；管理端全部路径独占 `applications/admin/router.tsx`（原生 `@tanstack/react-router` 文件式路由 `routes/` + `routeTree.gen.ts`）+ `applications/admin/upstream/`（`satnaing/shadcn-admin@de00d9a`）完整应用宿主，侧栏菜单、面包屑与权限元数据由 `route-manifest.ts` 派生。
- **管理端资源模块规范**：资源页面按 `features/<resource>/{index.tsx,api.ts,queries.ts,schema.ts,adapters.ts,components/}` 组织；服务端数据只用 TanStack Query（统一 query key 与 Mutation 失效），表单只用 React Hook Form + Zod（`@hookform/resolvers`），表格状态由 DataTable 统一管理（URL 驱动筛选/排序/分页 + `serverPagination` 服务端模式），页面只提供数据、Columns 与业务操作。
- **技术栈归属**：TanStack Query 管服务端数据；Zustand 仅管跨组件共享 UI；React Flow / ELK 管图与布局；Streamdown 管 Markdown；AI Elements 仅局部 Trace/Tool；shadcn/ui + Radix 管基础控件；TanStack Table + RHF/Zod 管管理端表格表单；Motion 遵循 `motion-design` Skill。
- **边界与保护**：`pages → features → 共享组件/hooks/lib`；严禁修改 `components/ui/upstream/*` 受保护源码；后端未支持能力（原位编辑、消息分支、归档）直接隐藏 UI。
- **数据真实性**：页面仅基于真实接口数据渲染，无数据显示规范 Empty State；禁止硬编码示例列表、Mock 回退或默认填充业务内容；Storybook/测试数据仅存在于 `.stories.tsx`/`.test.ts` 等测试资产中。规则见 [DATA_GOVERNANCE](../../docs/DATA_GOVERNANCE.md)。
- **验收**：执行 `pnpm lint:design`、`pnpm lint:governance`、单测及真实浏览器多视口（1440×900 / 768×1024 / 390×844）E2E 验收；不把源码引入等同功能完成。
