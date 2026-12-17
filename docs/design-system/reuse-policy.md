# Pattern-first 设计资产复用规范

> 本规范用于防止前端持续手写低质量自研页面与重复 UI 交互。所有前端改动必须先遵循本规范的选型优先级。

## 1. 复用优先级（Pattern-first 五级复用）
1. **完整产品模板（Product Template）**：管理端参考 `satnaing/shadcn-admin`，用户端参考 ChatGPT / Codex / Vercel Chatbot（App Shell + Tabbed Side Workspace）。
2. **完整交互模式（Interaction Pattern）**：优先采用 `shadcn/ui` 官方 AI Elements（Chat、MessageScroller、PromptInput、AttachmentChips、SubagentTrace、MarkdownContent）与 `ResizablePanelGroup` 分栏工作区。
3. **功能组合（L3 Blocks / Composite）**：优先复用现有 `DataTable`、`FormDialog`、`FormDrawer`、`ConfirmDialog`、`StatusBadge`、`HumanTaskForm`、`VariablePicker`、`ExecutionInspector`、`ArtifactViewer`。
4. **基础组件（UI Primitives）**：统一使用 `apps/frontend/components.json` 管理的 `shadcn/ui` + Radix UI + Lucide。禁止在页面中重新实现表格、选择器、抽屉、弹窗或可调整面板。
5. **领域必要自研**：仅当成熟方案无法满足多 Agent 领域需求（如 React Flow 业务画布、Workbench Session/DSL 映射、FEEL 条件编辑器）时允许自研，且必须在 PR 中说明原因。

## 2. 禁止事项
- **禁止看截图重画**：不得根据参考截图从零编写同类布局、表格工具栏、侧栏或聊天折叠面板。
- **禁止引入重叠框架**：不引入 Ant Design、Semi Design、FlowGram 或与 React Router / TanStack Query / Zustand 冲突的基础设施。
- **来源可追溯**：所有迁移的外部源码与 Blocks 必须在 [asset-registry.json](asset-registry.json) 中登记上游仓库、路径、版本/提交及许可证。
