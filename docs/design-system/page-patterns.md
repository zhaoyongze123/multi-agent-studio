# L4 页面模式

技术基线：React Router（待接入）、shadcn/ui 布局原语、TanStack Query、Zustand。App Shell 只管理导航、主题、全局身份和布局，不直接承担流程业务或订阅整个高频运行 store。

| 页面 | 模式 | 路由建议 |
|---|---|---|
| Dashboard | Content | / |
| Workflows | Content | /workflows |
| Studio | Workspace | /workflows/:workflowId/edit |
| Workspace | Workspace | /workspace/:conversationId? |
| Executions | Content | /executions |
| Live / Replay | Workspace | /executions/:runId/live 或 /replay |
| Agents / Inbox / Settings | Content | /agents、/inbox、/settings |

路由是目标契约，未实现时不得宣称可用。URL 持有实体标识、必要筛选和视图，刷新/深链恢复当前对象。服务器状态归 TanStack Query，编辑状态归 DSL 编辑模块，运行状态按 runId/nodeId 切片订阅；本地临时 UI 状态留在组件。禁止把相同服务端数据再维护一套 Zustand 缓存。

Content Layout 统一标题、主操作、筛选、表格、分页与空态；唯一间距所有者。Workspace Layout 使用 flex/min-h-0/min-w-0，顶部工具栏、可调整侧栏、画布或对话中心、独立滚动 Inspector；禁止固定大高度和重复 padding。Studio 使用节点库—画布—属性面板—调试台；Workspace 使用任务历史—业务交互—只读运行拓扑；Execution 使用运行列表/时间轴—版本拓扑—Inspector。

不同模式共享 GraphCanvas 和运行状态展示，Design/Debug 使用明确的草稿快照；Live/Replay 使用实际绑定发布版本。禁止回放读取当前草稿。宽度不足时折叠次级面板并保持主要任务可操作。
