# 双端全局外壳契约（App Shell & UserAccountMenu）

> 本契约覆盖管理端 `AppShell`（`shadcn-admin`）与用户端 `PortalShell`（ChatGPT-style AI Workspace）的统一规范。

## 1. 共享左下角账号菜单（`UserAccountMenu`）

- **唯一锚点**：管理端 `AppSidebar` 与用户端 `PortalShell` 左侧边栏的 `SidebarFooter` 必须挂载同一共享组件 `UserAccountMenu`。
- **触发器展示**：
  - 展开态：用户头像（首字母 `Avatar`）+ 显示名称（`displayName`）+ 角色徽章（`系统管理员` / `流程设计员` / `运行管理员` / `业务用户`）+ `ChevronsUpDown`。
  - 折叠态：仅显示头像，鼠标悬停 Tooltip 显示姓名与角色。
- **弹出菜单结构（`DropdownMenu`）**：
  1. 身份摘要头（显示名称、用户 ID / 邮箱、当前角色）。
  2. 「个人设置与偏好」：打开 `Dialog` 查看个人资料与默认主题偏好。
  3. 主题切换：「深色模式」/「浅色模式」（统一收口于此，禁止在页面顶部重复放置独立主题按钮）。
  4. 双端切换：
     - 用户端内：**仅当角色为 `designer`、`operator` 或 `admin` 时**显示「进入管理端 Studio」（跳转 `/`）；`end_user` **不渲染**该项。
     - 管理端内：显示「进入用户端 Workspace」（跳转 `/apps`）。

## 2. 管理端侧栏（`AppSidebar`）

- 分组结构（≤ 3 组）：
  - `工作空间`：概览首页（`/`）、待办中心（`/inbox`，带待处理徽标）、流程测试台（`/workspace`）。
  - `应用与构建`：应用管理（`/applications`）、流程中心（`/workflows`）、Agent 资源库（`/agents`）。
  - `运行与治理`：执行中心（`/executions`）、用户与权限（`/users`，**仅 `admin` 可见**）、系统设置（`/settings`）。
- 禁止在管理端普通导航菜单中平级堆砌「用户端门户」入口（统一收口在左下角 `UserAccountMenu`）。

## 3. 用户端侧栏（`PortalShell` — ChatGPT 风格）

- 必须使用 `SidebarProvider` + `Sidebar` + `SidebarInset`，不得退化为裸顶栏。
- 左侧边栏结构：
  - `SidebarHeader`：品牌标识 + 「应用广场」（`/apps`）入口。
  - `SidebarContent`：当处于 `/apps/:appId/chat` 时，显示「新建对话」按钮与当前应用历史会话列表（高亮当前 `conversationId`）；当处于 `/apps` 时，显示常用已发布应用快捷入口。
  - `SidebarFooter`：共享 `UserAccountMenu`。

## 4. Sidebar 组件状态测试矩阵

任何涉及 `PortalShell`、`AppSidebar` 或 `Sidebar` 基础组件的变更，必须覆盖以下状态并经过真实浏览器几何与视觉核验：

| 测试状态 | 检查标准 |
| --- | --- |
| 展开（Expanded） | 图标、标题、分组标签、操作菜单左对齐且间距一致 |
| 收起（Collapsed） | 所有图标（含品牌 Logo、导航项、历史会话项、底部头像）完整可见且水平居中，无右内边距挤压或裁切 |
| 悬浮（Hover） | 收起态显示对应 `Tooltip`（右侧弹出，无多余内部技术 ID）；展开态显示会话操作按钮 |
| 选中（Active） | 当前路由/当前会话高亮对比度清晰，不依赖纯色块以外的混淆指示 |
| 长标题（Long Text） | 使用 `truncate` 正确省略，不挤压左侧图标与右侧菜单按钮 |
| 窗口缩小（Narrow） | `1024x768` 及以下视口不产生横向溢出（`scrollWidth <= innerWidth`） |
| 连续展开收起 | 连续多次点击 `sidebar-trigger` 无布局抖动、状态丢失或图标错位 |
| 左右面板同时开启 | 主对话区消息流与输入框保持可阅读宽度与完整可用性 |
