# 应用基座集成与领域业务保护

## 基座集成规则

1. **原样引入应用壳与基础设施**：从 `satnaing/shadcn-admin@de00d9aecf83d50a2aba9770fdf25c4811b39281` 引入布局、导航、搜索、主题、DataTable 与页面骨架，保留原始组件组合方式。
2. **彻底清理上游演示资产**：
   - 删除 `@faker-js/faker` 依赖及 `src/features/users/data/users.ts` 等模拟数据集。
   - 删除上游 `sidebar-sponsors.tsx`、演示团队切换（`team-switcher.tsx` 若无多租户契约则替换为真实工作区标识）、虚构菜单项（如 Tasks/Help Center 演示页）。
   - 删除无后端接口支撑的按钮或操作（如假邀请链接、假导出、假重置密码），遵循“后端缺口不前端伪造”红线。
3. **不侵入 Chat 与 Workflow**：
   - 正式 Chat 端（`applications/chat/`）与 Playground（`features/sandbox/playground/`）的 `assistant-ui` Runtime 保持冻结。
   - 若管理端与 Chat 拆分为独立前端 App（ADR 0012 候选方案 C），共享契约、API Client、Auth 协议与领域组件必须下沉至 `packages/*`，严禁 `apps/*` 相互直接 import。

## 必须完整保留的 13 个核心业务域

迁移过程中不得为了迎合通用后台模板而削减以下平台核心能力：

| 业务域 | 当前模块入口 | 保护要求 |
|---|---|---|
| Agents | `features/agents/` | 保留真实 Agent 资源、能力配置与生命周期 |
| Native / Sandbox | `features/sandbox/{agents,models,skills,connectors,playground}/` | 保留 SDK、沙箱独立入口（ADR 0011）与系统内置资产只读保护 |
| Workbench | 外部 Provider 边界 | 保留与外部 Workbench 的隔离契约 |
| Models | `features/models/` | 保留供应商、模型凭证与能力配置 |
| Skills | `features/sandbox/skills/` | 保留运行时 Skill 业务管理（与 `.agents/skills/` 开发 Skills 隔离） |
| Connectors | `features/sandbox/SandboxConnectorsPage.tsx` | 保留真实工具及连接器契约（生产禁止 `builtin-mock`） |
| Applications | `features/applications/` | 保留版本、编排绑定与发布生命周期 |
| Workflows | `features/workflows/` | 保留 DSL 与业务校验 |
| Studio | `features/studio/` | 保留 React Flow / ELK 画布与命令 |
| Playground | `features/sandbox/playground/` | 保留 `assistant-ui` Runtime 装配与 SSE 调试 |
| Executions | `features/executions/` | 保留真实 SSE、`seq` 去重、拓扑与历史回放 |
| Human Tasks | `features/human-tasks/` | 保留人审、审批、拒绝与恢复 |
| Artifacts | 产物预览与工作区 | 保留业务产物与文件预览（`FilePreviewRenderer`） |
