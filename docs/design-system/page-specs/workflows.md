# 流程中心页面契约（Workflows）

> 对应路由：`/workflows`（允许角色：`designer`、`admin` 完整操作；`operator` 只读；`end_user` 403 拒绝）。生命周期规则见 [entity-lifecycle.md](../../product/entity-lifecycle.md)。

## 1. 页面布局与标题
- 使用 `ContentLayout` + `PageHeader`（标题 `流程中心`，无副标题小字）+ 主按钮「新建流程」。

## 2. 表格列与行操作（`DataTable`）
- **列定义**：流程名称与描述、分类、状态（`StatusBadge`：`draft` / `published` / `archived`）、当前发布版本（`vN` 或 `-`）、操作区。
- **行操作（按角色与状态收敛，禁止假按钮）**：
  1. `设计器`：进入 `/studio/:id`（仅 `designer`/`admin`）。
  2. `发布`：草稿态或有未发布变更时允许直接发布（仅 `designer`/`admin`）。
  3. `归档` / `恢复`：`published` 流程显示「归档」；`archived` 流程显示「恢复」。
  4. `删除`：点击后弹出 `ConfirmDialog` 二次确认；若后端返回 `409 Conflict`（被应用或历史运行引用），Toast 明确提示原因并引导使用「归档」。
