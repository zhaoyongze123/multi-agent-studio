# Multi-Agent Studio 产品规格与交互设计

> 文档状态：正式产品基线 · 区分「已实现」「正式设计要求」「待建设」

## 1. 产品定位

**Multi-Agent Studio（企业多智能体协作工作台）** 是构建于 Workbench 已有 Agent 之上的**上层多智能体协作与编排平台**，不重复建设 Agent 开发平台（Prompt 编辑器、模型接入、知识库、Tools 均由 Workbench 管理）。

| 平台 | 核心职责 |
| :--- | :--- |
| **Workbench** | 创建、配置、管理和运行单个 Agent |
| **Multi-Agent Studio** | 组织已有 Agent，定义业务 SOP 协作流程，执行业务任务，监控协作过程与人工介入 |

## 2. 使用角色与界面隔离

- **流程设计人员**（开发、业务专家、实施）：在 **Workflow Studio** 配置节点、变量映射、交接指令、Session 策略并发布版本。
- **业务使用人员**（客户员工）：在 **Workspace** 通过对话与表单提交业务任务、查看实时进度、参与人工确认、获取交付产物。
- **运行管理人员**（项目/业务负责人）：在 **Live Execution / Inbox / Replay** 监控状态、处理超限异常与人工审批、追溯历史。
- **系统管理员**：管理权限策略（CASL）、Agent 可用范围与全局运行策略。

## 3. 信息架构与三大工作空间

| 工作空间 | 对应模块 | 建设状态 |
| :--- | :--- | :--- |
| **Build · 构建** | `Workflows`（流程中心）、`Workflow Studio`（流程设计器）、`Agents`（Agent 资源库） | Studio / Agents 基础闭环已实现；流程中心多版本对比与拖拽新建待补齐 |
| **Run · 执行** | `Workspace`（协作工作台）、`Live Execution`（实时执行）、`Inbox`（待办中心） | Live Execution + 节点内人工介入已实现；独立 Workspace 三栏页与全局 Inbox 页待补齐 |
| **Observe · 观测** | `Executions`（执行历史）、`Replay`（历史回放）、Trace & Artifact Viewer | 执行列表、实时/回放状态归约、时间轴拖动与源码产物预览已实现；Trace 甘特图与富文本预览待补齐 |

## 4. 当前核心客户业务场景：出库数据计算与维护审批

预置流程：`wf_outbound_calc_maintenance`（[outbound-calc-workflow.ts](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/packages/workflow-dsl/src/presets/outbound-calc-workflow.ts)）

1. 用户提交出库批次任务（`batchId`、`businessRule`、`applicant`）。
2. **数据计算 Agent** 从出库业务系统获取最新明细并执行汇总与差异率核算。
3. **维护核验 Agent** 接收上游数据与计算结果，对照业务规则独立核验，输出 `passed` 与 `feedback`。
4. **条件分支（FEEL）**：
   - `passed = true` → **发起审批 Agent**（携带 `idempotencyKey` 幂等发起审批）→ 完成。
   - `passed = false` 且 `reworkCount < 2` → 将维护反馈传回数据计算 Agent，重新取数并再次计算。
   - 达到最大循环次数仍未通过 → 暂停流程并转入 **超限人工介入处理**（`DBOS.recv` 挂起），人工确认后恢复完成。
