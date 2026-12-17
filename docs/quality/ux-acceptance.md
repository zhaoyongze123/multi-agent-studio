# 交互体验验收门禁（UX Gate）

> 所有前端交付必须对照 [app-shell.md](../design/app-shell.md)、[interaction-patterns.md](../design/interaction-patterns.md)、[page-blueprints.md](../design/page-blueprints.md) 与 [state-patterns.md](../design/state-patterns.md) 完成逐项 UX 核对。

## 1. 布局与模式一致性

- [ ] **App Shell 统一**：管理端与用户端均采用各自标准左侧边栏，且左下角统一锚定 `UserAccountMenu`（头像、姓名、角色、个人设置、主题、受权限控制的双端切换）。
- [ ] **页面标题规范**：管理端 `PageHeader` 标题下不添加多余的解释性副标题小字。
- [ ] **高层次模式复用**：列表页复用 `DataTable` + `FormDialog`/`FormDrawer`；对话页复用 `ConversationWorkspace` + `AgentReportCard` + `ExecutionSidePanel`，不重复造轮子。

## 2. 交互反馈与状态覆盖

- [ ] **六态完整**：Loading（`Skeleton`）、Empty（`EmptyState`）、Error（`ErrorState` + 重试）、Reconnecting（断线重连）、Forbidden（403 引导）、Human-in-the-loop（显式确认，不默认勾选通过）。
- [ ] **双向联动有效**：对话汇报卡片中点击节点/产物可打开并定位侧边执行拓扑与 `ExecutionInspector`；画布点击节点可同步高亮汇报卡片步骤。
- [ ] **键盘与无障碍**：所有主要按钮、表单、菜单、弹窗支持键盘 Tab 聚焦与 Enter/Escape 操作，焦点轮廓可见。
