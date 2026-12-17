# L6 产品设计契约

## 产品定位与双端边界
Multi-Agent Studio 是构建在 Workbench 已有 Agent 之上的企业多智能体协作应用平台，不创建模型、知识库或独立 Agent Runtime。产品采用严格的双端分离架构：
- **管理端（Studio Console）**：面向 `designer` / `operator` / `admin`，承载应用治理、流程编排、版本发布、Agent 发现、执行运维、人工兜底与用户权限管理。
- **用户端（Workspace Portal，`/apps`）**：面向 `end_user` 及以上角色，采用 ChatGPT-style AI Chat Workspace，承载已发布应用发现、多轮对话、流式协作汇报、按需拓扑联动与成果交付。

Workbench Agent 来源与测试来源必须明确标识；未开放能力显示真实限制，不提供空按钮或假成功。

## 角色闭环与完整生命周期

| 角色 | 核心入口 | 完整业务闭环（含生命周期治理） |
|---|---|---|
| **流程设计人员 (`designer`)** | `/workflows`、`/studio/:id`、`/applications` | 创建→配置→校验→保存→发布版本→调试→**归档/恢复→安全删除（无引用校验）**→绑定并发布为应用 |
| **业务使用人员 (`end_user`)** | `/apps`、`/apps/:appId/chat` | 应用发现→新建/切换会话→自然语言发起任务→观察流式汇报→按需展开拓扑/检查产物→人工确认→获取结果 |
| **运行管理人员 (`operator`)** | `/`、`/executions`、`/inbox`、`/replay/:runId` | 态势感知→检索定位运行轮次→人工介入恢复→事后事件级回放审计 |
| **系统管理员 (`admin`)** | `/users`、`/settings` | 用户与角色分配（`end_user` / `designer` / `operator` / `admin`）→账号启停→连接与全局运行策略检查 |

权限规则以 [user-roles.md](../product/user-roles.md) 为权威来源，所有权限必须在服务端（NestJS Guard + `@RequireRoles`）强制校验，前端仅做呈现与 403 引导。资源生命周期与删除依赖约束以 [entity-lifecycle.md](../product/entity-lifecycle.md) 为权威来源。

## 页面与交互红线
1. 业务界面不泄露技术 ID、内部枚举、原始 JSON 或异常堆栈；开发者 Inspector 可按权限主动展开诊断。
2. 以业务名称和明确动作命名，**不用解释性副标题填充 PageHeader 空间**。
3. 双端左侧边栏左下角统一锚定共享 `UserAccountMenu`（头像、姓名、角色徽章、个人设置、主题切换、受权限控制的双端切换）。

## 需求记录与验收
每个非琐碎功能必须在 Issue 中声明角色、用户任务、入口、正常路径、失败路径、权限、资源生命周期、数据与副作用、预期业务结果，并同步更新 [requirements-traceability.md](../standards/requirements-traceability.md)。PR 逐项提供真实操作及结果证据；未支持的能力必须有明确限制而非占位假交互。

唯一主要客户样例为出库取数计算→独立维护核验→未通过重新取数计算→通过发起审批；超限走人工处理。审批提交不等于审批已通过，流程技术完成不等于业务成功。业务输入和输出由 DSL/Schema 定义，不允许在通用页面硬编码批次、节点 ID、业务阈值。第二个通用流程可作为自动化验证 fixture，不作为新增客户演示范围。
