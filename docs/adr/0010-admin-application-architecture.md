# 0010 管理端应用架构（Application-first Admin Architecture）

- 状态：已采纳
- 日期：2026-12-23
- 相关：[架构](../ARCHITECTURE.md)、[Chat 应用模板](0008-upstream-chat-application-architecture.md)、[开发规范](../DEVELOPMENT.md)

## 背景

管理端此前已引入 shadcn/ui、TanStack Table、React Hook Form 等组件与工具，但没有复用成熟后台应用的页面组织方式，导致三类结构性问题：

1. 路由信息在 `App.tsx`、`AppSidebar.tsx`、`Header.tsx`、`route-loaders.ts` 四处分别维护，已经出现 `/models` 缺少面包屑分支等实际不一致。
2. 巨型页面同时承担查询、筛选、表单状态、业务动作与全部配置 JSX（如 `ApplicationsPage.tsx` 1258 行）。
3. 表单状态大量以独立 `useState` 手工维护，未统一接入已安装的 React Hook Form 与 Zod 契约。

## 选项

- 方案 A：引入 shadcn-admin 全套仓库，切换到 TanStack Router，并用其示例页面替换现有管理端。
- 方案 B：保持现有页面与路由框架，仅按页面逐个拆组件，不改变路由、表单与页面模式。
- 方案 C：保留 React Router 7、TanStack Query/Table、RHF 与真实后端接口，移植 shadcn-admin（MIT）的应用壳与页面组织模式，建立统一 Route Manifest 与 Feature-based 业务模块，分阶段重构。

## 决定

采用方案 C，确立管理端为独立逻辑子系统，与用户端 Chat（assistant-ui）、流程编排 Studio（React Flow / ELK）并列，共享 React Query、API Adapter、Contracts、权限、shadcn/ui 与 Motion；不拆独立部署前端、不引入微前端。

- 管理端应用壳、唯一 Route Manifest 与权限守卫归属 `apps/frontend/src/applications/admin/`：`AdminApplication`、`route-manifest.ts`、`navigation.ts`、`routes/AdminRouteGuard.tsx`。
- 路由注册、侧栏菜单、顶栏面包屑、权限级别与悬停预加载统一由 Route Manifest 派生；现有路径保持兼容并保留 `/sandbox` 重定向。
- 页面遵循 Feature-based 模块组织（`index.tsx` 组装、`api/queries/schema/adapters` 与 `components/hooks` 分离），逐步拆分巨型页面并接入 React Hook Form + Zod。
- shadcn-admin 只移植页面组织与布局模式，不引入其 TanStack Router、示例用户、模拟任务或演示操作。
- 能力归属登记于 [capability-ownership.json](../design-system/capability-ownership.json) 的 `admin-application-shell`；旧 `components/layout/AppShell.tsx`、`AppSidebar.tsx`、`Header.tsx` 删除，由架构门禁防止回归。

## 后果

- 新增管理端页面只需在 Route Manifest 增加一条记录，菜单、面包屑、权限与预加载自动一致。
- 管理端与用户端路由装配在 `App.tsx` 中边界清晰，各自拥有应用壳与路由加载器。
- 旧路径书签与 E2E 选择器保持有效，但迁移期需要维护旧路径重定向并在后续 PR 中持续清理重复实现。
- Native 资产与 Provider 入口合并必须等待后端契约明确后推进，不能仅凭菜单合并伪造统一。
