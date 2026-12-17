# 产品架构规范（Product Architecture）

> 本文档定义 Multi-Agent Studio 的双端产品形态、核心能力边界、共享底座与 Workbench 平台分工，是所有后续产品与工程开发的上游约束。基础业务背景参见 [product-spec.md](./product-spec.md)。

## 1. 产品定位与双端形态

Multi-Agent Studio 是构建在企业 Workbench 已有 Agent 能力之上的**企业级多智能体协作应用平台**。产品采用**严格的双端分离（Dual-Portal）架构**，分别服务两类核心场景：

| 端别 | 英文标识 | 目标用户 | 核心职责 | 交互范式 |
|---|---|---|---|---|
| **管理端** | **Studio（Admin Console）** | 流程设计者、运行管理员、系统管理员 | 应用发布管理、流程编排调试、版本发布、Agent 发现、执行运维、人工兜底与用户权限治理 | SaaS 管理后台（`shadcn-admin`）+ 专业画布工作室（React Flow） |
| **用户端** | **Workspace（End-User Portal）** | 普通业务人员（客户员工） | 发现已发布应用、管理多轮业务会话、自然语言发起任务、查看 Agent 协作汇报、按需展开实时拓扑与成果产物 | AI 对话工作空间（ChatGPT-style Shell + 侧边可折叠拓扑面板） |

## 2. 双端共享能力 vs 端专属能力

双端**不是**两套割裂的系统，也不是同一套管理界面对不同用户做简单隐藏；它们共享同一套领域底座，但拥有独立的信息架构与交互体验：

```mermaid
flowchart TB
  subgraph Portals["双端独立表现层与信息架构"]
    Admin["管理端 Studio\n(/, /applications, /workflows, /studio, /executions, /inbox, /agents, /users, /settings)"]
    User["用户端 Workspace\n(/apps, /apps/:appId/chat/:conversationId?)"]
  end

  subgraph SharedUI["双端共享领域交互能力"]
    Shell["统一身份与门户切换 (UserAccountMenu)"]
    Conv["ConversationWorkspace / AgentReportCard"]
    Exec["ExecutionSidePanel (WorkflowCanvas + ExecutionInspector)"]
    Human["HumanTaskForm / ArtifactViewer / useRunStream"]
  end

  subgraph SharedCore["共享后端领域服务与运行时 (NestJS + PostgreSQL + DBOS)"]
    IAM["Identity & RBAC (users / roles / @RequireRoles)"]
    AppConv["ApplicationsService / ConversationsService"]
    Runtime["RunsService / DSL Interpreter / EventStore / SessionManager"]
    Adapter["AgentAdapter (A2A / Workbench SDK)"]
  end

  Admin --> SharedUI
  User --> SharedUI
  SharedUI --> SharedCore
```

## 3. 与 Workbench 平台的职责边界

| 能力域 | Workbench 平台 | Multi-Agent Studio |
|---|---|---|
| Agent 构建与模型托管 | 创建、配置、管理底层 Agent、模型与基础工具 | 发现并引用已有 Agent，编排协作顺序、变量交接与局部 `Supervisor` |
| 流程与会话 | 提供底层单 Agent 会话执行能力 | 管理多 Agent 协作工作流、`Application` 发布、`Conversation` 多轮业务上下文 |
| 身份与权限 | 提供网关鉴权身份（`x-workbench-user-id`） | 维护本平台角色（`end_user` / `designer` / `operator` / `admin`）与资源访问控制 |
| 可观测与人工协同 | 单 Agent 调用日志 | 端到端业务运行拓扑、流式汇报、人工确认挂起恢复、全链路历史回放 |

## 4. 关键架构原则

1. **权限决定能力边界**：前端双端切换入口仅作为导航便利，真实访问控制必须在后端 API（NestJS Guard + `@RequireRoles`）强制校验。
2. **领域对象单一事实来源**：用户端看到的汇报、拓扑、产物与管理端看到的执行详情、历史回放共享同一份 `ExecutionEvent` 与 `RunSnapshot`。
3. **不向业务用户暴露编排复杂度**：普通业务用户进入 `/apps` 后直接消费已发布 `Application`，无需理解节点 DSL、变量表达式或草稿版本。
