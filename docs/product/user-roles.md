# 用户角色与权限模型（User Roles & RBAC）

> 本文档定义 Multi-Agent Studio 的四角色 RBAC 模型、前后端权限矩阵及身份解析规范。所有管理端路由与敏感接口必须严格执行后端鉴权，禁止仅靠前端菜单隐藏代替权限控制。

## 1. 角色定义

| 角色标识 | 中文名称 | 典型人员 | 核心职责与允许空间 |
|---|---|---|---|
| `end_user` | **业务使用人员** | 客户员工、一线业务员 | 仅可访问用户端 Workspace（`/apps` 与对话工作台），使用已发布应用、发起多轮会话、查看自己会话的执行状态与产物、处理指派给当前任务的人工确认 |
| `designer` | **流程设计人员** | 业务专家、AI 实施工程师 | 具备 `end_user` 全部能力，可进入管理端编排、调试、发布工作流与绑定应用（`/workflows`、`/studio`、`/applications`、`/agents`），查看个人/调试运行记录 |
| `operator` | **运行管理人员** | 项目负责人、业务运维 | 具备 `end_user` 全部能力，可进入管理端监控全局运行（`/`、`/executions`、`/replay`）、处理人工待办（`/inbox`）、查看应用与 Agent 状态，但不可修改流程 DSL 或管理用户权限 |
| `admin` | **系统管理员** | 平台管理员 | 拥有系统全部权限，额外负责用户角色分配、账号启停（`/users`）及全局系统策略配置（`/settings`） |

## 2. 路由与功能权限矩阵

| 路由 / 功能模块 | `end_user` | `designer` | `operator` | `admin` |
|---|---|---|---|---|
| **用户端应用广场** `/apps` | 允许 | 允许 | 允许 | 允许 |
| **用户端对话工作台** `/apps/:appId/chat` | 允许 | 允许 | 允许 | 允许 |
| **管理端概览首页** `/` | **拒绝 (403)** | 允许 | 允许 | 允许 |
| **应用管理** `/applications`（新建/编辑/发布应用） | **拒绝 (403)** | 允许 | 只读 | 允许 |
| **流程中心** `/workflows` & **设计器** `/studio/:id` | **拒绝 (403)** | 允许 | 只读 | 允许 |
| **Agent 资源库** `/agents` | **拒绝 (403)** | 允许 | 允许 | 允许 |
| **执行中心** `/executions` & **回放** `/replay/:runId` | **拒绝 (403)** | 允许 | 允许 | 允许 |
| **待办中心** `/inbox` | **拒绝 (403)** | 允许 | 允许 | 允许 |
| **用户与权限管理** `/users` | **拒绝 (403)** | **拒绝 (403)** | **拒绝 (403)** | 允许 |
| **系统设置** `/settings` | **拒绝 (403)** | **拒绝 (403)** | 只读 | 允许 |
| **左下角「切换管理端」入口** | **隐藏** | 显示 | 显示 | 显示 |

## 3. 后端 API 权限矩阵

| 接口分组 | 允许角色 | 说明 |
|---|---|---|
| `GET /api/health`、`GET /api/me` | 已认证用户 | 返回当前用户身份（`id`, `displayName`, `role`, `status`）与可访问端列表 |
| `GET /api/applications?status=published` | 全部角色 | 用户端仅可查询已发布应用 |
| `GET/POST /api/applications/:appId/conversations`、`GET/POST /api/conversations/:id*` | 全部角色 | 后续须校验会话归属与租户隔离 |
| `GET /api/runs/:runId/snapshot\|events\|artifacts` | 全部角色 | 用户端仅可查看自身发起或关联会话的 Run；管理端（`designer`/`operator`/`admin`）可全局查看 |
| `POST /api/human-tasks/:taskId/resolve` | 全部角色（限归属会话）或 `operator`/`admin` | 用户端可在对话内处理当前运行的人工确认 |
| `GET /api/dashboard`、`GET /api/runs`、`GET /api/human-tasks` | `designer`, `operator`, `admin` | `end_user` 调用返回 `403 Forbidden` |
| `POST/PUT/DELETE /api/workflows*`、`POST/PATCH /api/applications` | `designer`, `admin` | `end_user` 与 `operator` 调用返回 `403 Forbidden` |
| `GET/POST/PATCH /api/admin/users*` | `admin` | 仅 `admin` 可管理用户与角色分配，其余角色返回 `403 Forbidden` |

## 4. 身份解析与本地开发支持

1. **生产环境**：由 Workbench 网关注入经校验的 `x-workbench-user-id`；`ActorGuard` 查询 `users` 表解析角色（未登记用户按受控默认策略降级或拒绝，禁止默认赋予 `admin`）。
2. **本地开发与自动化测试**：
   - 默认开发账号为 `admin`（仅限 `NODE_ENV !== 'production'`），确保本地演示开箱可用。
   - 支持通过请求头 `x-dev-role` 或本地身份切换接口验证 `end_user` / `designer` / `operator` / `admin` 四种角色权限边界，并在 E2E 测试中覆盖 `end_user` 访问 `/api/dashboard` 或 `/applications` 被真实拦截（403）的场景。
