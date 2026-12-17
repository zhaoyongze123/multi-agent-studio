# 信息架构与导航规范（Information Architecture）

> 本文档定义管理端（Studio）与用户端（Workspace）各自独立的页面树、导航分组、URL 约定与职责边界。

## 1. 总体路由结构

系统按受众拆分为两个顶层 Shell：

- **用户端 Workspace Shell（`PortalShell`）**：面向业务用户，路径前缀为 `/apps`。
- **管理端 Studio Shell（`AppShell`）**：面向设计者、运维与管理员，承载管理后台与工作室路由。

## 2. 用户端信息架构（Workspace）

用户端采用 **AI Chat Workspace** 信息架构，去除一切管理概念（无流程 DSL、无节点配置、无全局监控列表）：

```text
用户端 Workspace (/apps)
├── 左侧边栏（可折叠，ChatGPT 风格）
│   ├── 应用切换 / 回到应用广场 (/apps)
│   ├── 新建对话（当前应用下发起新任务）
│   ├── 历史会话列表（按时间倒序，点击切换 /apps/:appId/chat/:conversationId）
│   └── 底部固定：UserAccountMenu（头像、姓名、角色、个人设置、主题、管理端入口[仅限有权限角色]）
└── 主内容区
    ├── /apps                              → 应用广场（已发布业务应用卡片目录）
    └── /apps/:appId/chat/:conversationId? → 对话工作台（Chat 消息流 + Agent 汇报 + 可收起右侧实时执行拓扑）
```

## 3. 管理端信息架构（Studio）

管理端采用 **SaaS Admin Console** 分组导航（控制在一级分组 ≤ 4 组，总导航项 ≤ 9 项，避免导航膨胀）：

```text
管理端 Studio (/)
├── 工作空间
│   ├── /               → 概览首页（Dashboard：待人工处理、未结束执行、近24小时失败、常用发布流程）
│   └── /inbox          → 待办中心（人工确认审批队列与处理抽屉）
├── 应用与构建
│   ├── /applications   → 应用管理（创建/编辑应用、绑定已发布工作流版本、控制上下线）
│   ├── /workflows      → 流程中心（业务流程列表、版本管理、发布、进入设计器）
│   ├── /studio/:id     → 流程设计器（三栏式画布：节点库 / React Flow / 属性与调试）
│   └── /agents         → Agent 资源库（Workbench / A2A Agent 能力发现与可用性检查）
├── 运行与治理
│   ├── /executions     → 执行中心（运行列表、实时监控 /executions/:runId、历史回放 /replay/:runId）
│   ├── /users          → 用户与权限（仅 admin 可见：用户列表、角色分配、状态启停）
│   └── /settings       → 系统设置（连接状态、数据库/引擎/A2A 运行策略）
└── 左侧底部固定：UserAccountMenu（头像、姓名、角色、个人设置、主题、「进入用户端 Workspace」）
```

## 4. 旧 `/workspace` 路由收敛策略

- 历史 PoC 遗留的 `/workspace`（单页填参启动流程的调试台）保留为管理端内部的**流程快速测试入口**或逐步收敛至 `/studio/:id` 调试与 `/apps/:appId/chat` 业务使用，不再作为普通业务用户的主工作台。
- 普通业务用户（`end_user`）登录后默认落点为 `/apps`；若访问管理端路由，展示统一 `403 无权访问` 状态页并提供返回 `/apps` 入口。
