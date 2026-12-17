# 双端全局应用布局规范（App Shell Specification）

> 本文档定义管理端（Studio）与用户端（Workspace）的全局外壳规范。L1/L2 视觉 Token 与基础控件见 [theme-spec.md](../design-system/theme-spec.md) 与 [reuse-policy.md](../design-system/reuse-policy.md)。

## 1. 统一设计原则

1. **共享身份锚点，独立导航结构**：双端各自使用符合目标心智模型的左侧边栏，但左下角统一锚定共享组件 `UserAccountMenu`。
2. **禁止裸顶栏替代工作区外壳**：用户端不得退化为仅有一条顶栏的孤立页面，必须提供 ChatGPT 风格的可折叠左侧边栏（应用入口、新建对话、历史会话、左下角账号菜单）。
3. **权限驱动双端切换**：双端切换入口收口在左下角 `UserAccountMenu` 中，且仅当用户角色为 `designer`、`operator` 或 `admin` 时展示「进入管理端 Studio」选项。

## 2. 管理端外壳（`AppShell` — SaaS Admin Console）

基于 `shadcn-admin` `sidebar-07`（`SidebarProvider` + `Sidebar` + `SidebarInset`）：

- **左侧边栏（`AppSidebar`，可折叠至图标模式）**：
  - 顶部：品牌标识 `Multi-Agent Studio` + 端标签 `Studio`。
  - 中部：分组导航（`工作空间`、`应用与构建`、`运行与治理`，按角色过滤可见项，如 `/users` 仅 `admin` 可见）。
  - 底部：共享 `UserAccountMenu`（用户头像、姓名、角色徽章；点击弹出菜单包含「个人设置与偏好」、深色/浅色主题切换、「进入用户端 Workspace」）。
- **主区域顶栏（`Header`）**：`SidebarTrigger` + 垂直分隔符 + 路由面包屑。

## 3. 用户端外壳（`PortalShell` — AI Chat Workspace）

基于 `SidebarProvider` + `Sidebar` + `SidebarInset` 构建与 ChatGPT 同构的极简工作空间：

- **左侧边栏（可折叠）**：
  - 顶部：品牌标识 `Multi-Agent` + 「应用广场」入口（`/apps`）。
  - 主操作：当处于某应用对话时，提供「新建对话」按钮，以及该应用下的**历史会话列表**（按最近活跃排序，当前会话高亮）。
  - 底部：共享 `UserAccountMenu`（用户头像、姓名、角色徽章；点击弹出菜单包含「个人设置与偏好」、深色/浅色主题切换；仅对非 `end_user` 角色展示「进入管理端 Studio」）。
- **主区域顶栏（紧凑页头）**：`SidebarTrigger` + 当前页面标题（应用广场或当前应用/对话标题）+ 必要操作（如对话页右侧「执行拓扑」开关）。

## 4. 共享左下角账号菜单（`UserAccountMenu`）

| 要素 | 规范 |
|---|---|
| 触发器 | 头像（首字母缩略 `Avatar`）+ 显示名称 + 角色徽章（如 `系统管理员` / `业务用户`）+ 展开图标；侧栏折叠时仅显示头像 Tooltip |
| 弹出菜单项 1 | 账号信息头（姓名、邮箱/ID、当前角色） |
| 弹出菜单项 2 | 「个人设置与偏好」（打开偏好设置 Dialog，支持查看个人资料、切换默认主题等） |
| 弹出菜单项 3 | 主题切换（「深色模式」/「浅色模式」） |
| 弹出菜单项 4 | 双端切换（用户端内对有权限角色显示「进入管理端 Studio」；管理端内显示「进入用户端 Workspace」） |
| 禁止事项 | 禁止在多个页面顶部单独重复实现主题切换按钮或双端跳转按钮 |
