# 应用管理页面契约（Applications）

> 对应路由：`/applications`（允许角色：`designer`、`admin` 完整操作；`operator` 只读；`end_user` 403 拒绝）。

## 1. 页面结构
- 使用 `ContentLayout` + `PageHeader`（标题 `应用管理`，无副标题小字）+ 主按钮「新建应用」。
- 使用 `DataTable` 展示：应用名称与描述、绑定工作流、发布状态（`StatusBadge`：`published` / `draft` / `archived`）、操作列（`编辑`、`打开用户端`）。

## 2. 创建与编辑弹窗（`FormDialog`）
- 表单控件严格使用 `shadcn/ui`（`Input`、`Textarea`、`Select`），禁止原生 `<select>`。
- 字段：应用名称（必填）、应用描述、绑定工作流（列表仅展示存在或可发布的工作流）、发布状态。
- 提交中禁用重复点击，成功后刷新 `['applications']` 查询并关闭弹窗。
