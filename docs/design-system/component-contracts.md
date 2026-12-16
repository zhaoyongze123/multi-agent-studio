# L3–L2 组件契约与复用清单

## L2 基础组件
采用 shadcn/ui 官方组件源码与 Radix 原语（按需接入），Lucide 图标，Sonner Toast（待接入）。Button、Input、Select、Dialog、Sheet、Tabs、DropdownMenu、Command、Tooltip、Checkbox、Slider、Table、Badge、Skeleton、Alert 等由共享 ui 目录统一。不得在页面重新实现对应控件；可访问性、键盘/焦点和语义保持上游契约。shadcn 源码可维护但不得为每页复制一份。原生语义 HTML 在组件内部或上游不提供的合理场景可用，不搞形式主义。

## L3 复合组件目录（目标，不代表已实现）
| 组件 | 技术 | 职责/禁止 |
|---|---|---|
| AppShell / PageHeader / DataTable | Router、shadcn、TanStack Table | 内容/工作空间布局、分页筛选，不持有客户业务 |
| FormDialog / FormDrawer / ConfirmDialog | Radix、React Hook Form、Zod | 表单、校验、dirty state、提交反馈 |
| EmptyState / ErrorState / AccessDenied / StatusBadge | shadcn | 一致状态与可恢复操作 |
| GraphCanvas / NodeCard / Edge | React Flow、ELK | DSL 投影、四模式策略，不执行流程 |
| NodeLibrary / NodeConfigInspector | shadcn、RHF、Zod | 按节点契约配置，不自行发明节点类型 |
| VariablePicker / InstructionEditor | 共享 resolver、CodeMirror 6 | 作用域、类型、原子变量标签，文本与 refs 原子更新 |
| ExecutionInspector / TraceTimeline | 共享事件、Zustand、CSS/SVG | 执行轮次、尝试、时间轴、业务反馈 |
| ArtifactViewer / FilePicker | 经批准预览库、浏览器原语 | 按 MIME 预览、受控下载、统一失败与权限 |
| HumanTaskPanel | RHF、Zod | 真实待办和一次性提交，按权限恢复 |

优先复用当前组件；再查现有依赖、OA 可迁移资产、成熟开源。新增复合组件应有明确调用者、输入输出、状态、无障碍、测试；禁止仅为改名而封装。页面不得直接 fetch 或自行重复错误处理，统一业务 API/query hooks。复合组件不得直接耦合预置客户 ID。Storybook 作为可独立验证的组件状态证据（待接入），不替代组成业务 E2E。

现有 WorkflowCanvas、WorkflowNodeCard、WorkflowEdge、InstructionEditor、AgentInspector 是迁移起点；尚无正式 shadcn/ui 组件目录和上述全部复合组件。现有 PoC 豁免逐项移除，不能扩大豁免。
