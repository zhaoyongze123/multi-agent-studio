# 高层交互模式与四层复用规范（Interaction Patterns）

> 本文档确立 L1–L4 四层前端复用体系，禁止只复用基础控件却自研低质量页面布局。设计系统基础规范参见 [README.md](../design-system/README.md)。

## 1. 四层前端复用矩阵

| 复用层次 | 定位 | 权威基准 / 已有资产 | 适用范围 |
|---|---|---|---|
| **L1 基础组件** | 原子交互控件 | `shadcn/ui` + Radix UI + Lucide Icons | `Button`、`Input`、`Select`、`Dialog`、`DropdownMenu`、`Avatar`、`Badge`、`Tabs`、`Skeleton` |
| **L2 业务组合组件** | 跨页面通用功能件 | `apps/frontend/src/components/composite/` | `DataTable`、`FormDialog`、`FormDrawer`、`PageHeader`、`StatusBadge`、`EmptyState`、`ErrorState`、`HumanTaskForm`、`DynamicSchemaForm` |
| **L3 交互模式** | 完整领域操作范式 | `features/conversation/`、`features/studio/`、`components/workflow/` | `ConversationWorkspace`（AI Chat Workspace）、`ExecutionSidePanel`（可折叠拓扑 + 检查器）、`ExecutionInspector`（Master-Detail 详情）、`ArtifactViewer`、`StudioToolbar` + `NodePalette` |
| **L4 产品布局** | 全局产品外壳 | `AppShell`（`shadcn-admin`）、`PortalShell`（ChatGPT-style Shell）、`ContentLayout`、`WorkspaceLayout` | 管理端 SaaS Console、用户端 AI Chat Workspace、三栏式流程设计器 |

## 2. 核心交互范式规范

### 2.1 AI Chat Workspace（用户端对话工作台）
- **参考基准**：ChatGPT / Claude 现代对话工作台。
- **核心规范**：
  - 居中、舒适阅读宽度的消息流（`max-w-3xl` ~ `max-w-4xl`），用户消息右对齐气泡，Agent 协作汇报采用结构化卡片左对齐呈现；
  - 对话区内部不再嵌套第二套历史侧栏（历史会话统一收归外层 `PortalShell` 左侧边栏）；
  - 右侧执行拓扑面板默认按需展开（或发送任务后平滑展开），可随时一键收起，保证阅读与输入区域宽敞。

### 2.2 SaaS Admin Console（管理端列表与治理页）
- **参考基准**：Linear + `shadcn-admin`。
- **核心规范**：
  - 页面顶部统一使用 `ContentLayout` + `PageHeader`（**标题下严禁添加多余的解释性副标题小字**）；
  - 列表页统一使用 `DataTable`（搜索、筛选、排序、分页、操作列）；
  - 创建/编辑操作统一使用 `FormDialog` / `FormDrawer`，禁止跳转散乱表单页；
  - 严禁出现无法真实计算的虚构统计指标或静态假状态。

### 2.3 消息与执行拓扑双向联动（Bidirectional Sync）
- **单一数据源**：`useRunStream` + `useRuntimeStore`（`snapshot` + `selectedNodeId`）。
- **联动规则**：
  - 点击汇报卡片中任意 Agent 步骤或产物标签 → 打开右侧 `ExecutionSidePanel` 并选中对应节点（`setSelectedNodeId`），同步展示 `ExecutionInspector`；
  - 在 React Flow 画布中点击任意节点 → 汇报卡片中对应步骤高亮，同时 `ExecutionInspector` 切换至该节点输入/输出/产物/人工待办。
