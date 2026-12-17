# Pattern-first 设计资产复用规范

> 本规范用于防止前端持续手写低质量自研页面与重复 UI 交互。所有前端改动必须先遵循本规范的选型优先级。

## 1. 复用优先级（Pattern-first）
1. **成熟上游页面模式与区块（Patterns / Blocks）**：优先从 `satnaing/shadcn-admin`、`shadcn/ui` Registry Blocks（如 `sidebar-07`、AI Elements、Trace、Item）以及 ReUI 免费开源资产中迁移完整交互源码，再绑定本项目业务契约。
2. **官方基础组件（UI Primitives）**：统一使用 `apps/frontend/components.json` 管理的 `shadcn/ui` + Radix UI + Lucide。禁止在页面中重新实现表格、选择器、抽屉、弹窗或可调整面板。
3. **L3 公共业务复合组件（Composite / Workflow）**：优先复用现有 `DataTable`、`FormDialog`、`FormDrawer`、`ConfirmDialog`、`StatusBadge`、`HumanTaskForm`、`VariablePicker`、`ExecutionInspector`、`ArtifactViewer`。
4. **领域必要自研**：仅当上游无对应实现（如 React Flow 业务画布、Workbench Session/DSL 映射、FEEL 条件编辑器）时允许自研，且必须在 PR 中说明原因。

## 2. 禁止事项
- **禁止看截图重画**：不得根据参考截图从零编写同类布局、表格工具栏、侧栏或聊天折叠面板。
- **禁止引入重叠框架**：不引入 Ant Design、Semi Design、FlowGram 或与 React Router / TanStack Query / Zustand 冲突的基础设施。
- **来源可追溯**：所有迁移的外部源码与 Blocks 必须在 [asset-registry.json](asset-registry.json) 中登记上游仓库、路径、版本/提交及许可证。
