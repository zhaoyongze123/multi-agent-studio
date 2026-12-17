# Frontend 局部规则

继承 [根规则](../../AGENTS.md)，不可放宽。修改前必读 [六层设计系统](../../docs/design-system/README.md)、[Pattern-first 复用规范](../../docs/design-system/reuse-policy.md)、[能力归属表](../../docs/design-system/capability-ownership.json)、[资产登记表](../../docs/design-system/asset-registry.json)、[主题规范](../../docs/design-system/theme-spec.md)、[页面模式](../../docs/design-system/page-patterns.md)、[组件契约](../../docs/design-system/component-contracts.md) 与对应 [领域专项](../../docs/design-system/domain-patterns/README.md)。

## 技术能力归属（强制）

| 能力 | 唯一负责方案 | 允许自研的范围 |
|---|---|---|
| 服务端数据、请求缓存、失效 | TanStack Query | query keys、query functions、DTO/API 适配 |
| 跨组件共享 UI 状态 | Zustand | 本产品特有的状态字段与 actions |
| 局部临时状态 | React state | 当前组件内部短生命周期状态 |
| Chat、Thread、Composer、消息交互 | assistant-ui | 将现有业务数据接入 ExternalStoreRuntime 的适配 |
| AI 交互视觉模式 | shadcn/ui 官方 AI Elements | 产品专属的 Agent/业务展示组件 |
| Markdown / 流式 Markdown | Streamdown | Markdown 外层业务容器和样式配置 |
| 图形编辑与交互 | React Flow（`@xyflow/react`） | 工作流 DSL 节点、边及业务命令适配 |
| 自动布局与边路由 | ELK（`elkjs`） | ELK 输入/输出适配，不得另写通用布局/避障算法 |
| 基础 UI | shadcn/ui + Radix UI | 设计系统主题、组合组件和业务封装 |
| 表格 | TanStack Table + shadcn Table | 列定义、业务筛选和数据适配 |
| 表单 | React Hook Form + Zod | 业务 Schema、字段联动和领域校验 |

具体边界以 capability-ownership.json 和 lockfile 为准。不要因为某个库已安装，就假定任意版本都支持某 API；必须核对当前锁定版本的类型声明和官方资料。

## 开发前必做

1. 搜索仓库已有组件、hooks、stores、features 和 packages，禁止在不知道已有实现的情况下新建同类组件。
2. 检查能力归属表和资产登记表，确认该能力的唯一 owner。
3. 检查已安装依赖当前版本的官方 API、类型声明和示例，优先直接使用官方 primitives、adapters、blocks 或 registry。
4. 在 PR 复用审查表中记录复用对象、源码路径、适配范围和证据。
5. 如果确实不能复用，按根规则提交自研例外说明；不得先自研、事后补理由。

## 明确禁止

- 禁止在 assistant-ui 已负责的 Chat/Thread/Composer/Message 生命周期之外再维护一套通用聊天状态或通用输入交互。
- 禁止只引入 assistant-ui 作为容器，却继续手写其已提供的通用输入、消息、附件、滚动和操作交互；业务数据通过薄 adapter 接入。
- 禁止将 shadcn AI Elements 当作第二套 Chat Runtime；它负责视觉组件/交互模式，消息生命周期仍归 assistant-ui。
- 禁止自行实现通用 Markdown 解析、通用表格、通用弹窗/抽屉、通用可调整面板、通用文件格式解析或通用图布局算法。
- 禁止 React Flow 本地 nodes/edges 成为 DSL 之外的第二份可写业务事实来源；图编辑必须通过统一领域命令更新 DSL。
- 禁止把服务端数据复制到 Zustand 形成另一套可独立修改的缓存；服务端数据使用 TanStack Query，Zustand 只保存需要跨组件共享的客户端状态。
- 禁止根据截图从零重画成熟产品已有的通用布局和交互。
- 禁止为了局部页面效果引入与现有技术栈重叠的组件库、状态管理、请求缓存或图编辑框架。

## 允许的领域自研

仅限成熟通用方案不提供的产品领域能力，例如：
- ExecutionEvent / RunSnapshot 到 Agent Activity / Message Parts 的业务投影；
- Workflow DSL 与 React Flow nodes/edges 之间的映射及领域命令；
- Chat、流程拓扑、节点详情、产物之间的产品级联动；
- Workflow Output Schema 到业务结果卡片的呈现；
- Workbench Session、Agent 身份、人工任务和企业业务权限的适配。

以上代码必须消费既有数据契约和成熟框架，不得顺带重新实现消息运行时、事件传输、图形引擎或通用 UI 基础设施。

## 页面与交互验收

- App Shell 不包含客户流程 ID、固定业务表单或完整 runtime 订阅；输入/结果由 DSL 驱动。四模式共享画布；Live/Replay 使用实际版本。
- 修改已有页面前阅读对应页面级设计契约，逐元素核对功能、字段、按钮、状态、数据和生命周期，不以截图或组件数量代替产品闭环。
- UI 改动提供真实浏览器 E2E、截图目视检查、错误/空/加载态及键盘可操作性；不新增 PoC 豁免。
- 新组件必须说明为什么现有 shadcn/Radix、AI Elements、assistant-ui 或已有 composite 不能满足需求；没有说明不得新增。
