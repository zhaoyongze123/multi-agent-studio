# Frontend 局部规则

继承 [根规则](../../AGENTS.md)，不可放宽。修改前必读 [六层设计系统](../../docs/design-system/README.md)、[Pattern-first 复用规范](../../docs/design-system/reuse-policy.md)、[能力归属表](../../docs/design-system/capability-ownership.json)、[资产登记表](../../docs/design-system/asset-registry.json)、[主题规范](../../docs/design-system/theme-spec.md)、[页面模式](../../docs/design-system/page-patterns.md)、[组件契约](../../docs/design-system/component-contracts.md)、[响应式与移动端交互规范](../../docs/design-system/responsive-design-spec.md) 与对应 [领域专项](../../docs/design-system/domain-patterns/README.md)。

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
| 动效与微交互 | CSS Tokens + Motion + Motion Primitives | [motion.ts](src/lib/motion.ts) Token、Motion Primitives 源码适配与业务状态映射 |
| 响应式与移动端交互 | Tailwind CSS + shadcn/ui Sidebar / Sheet / Drawer (`vaul`) | [useViewportMode.ts](src/hooks/useViewportMode.ts) 视口判定与桌面/移动端视图编排，禁止复制移动端独立页面 |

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

## 动效与交互设计触发规则（渐进式加载）

涉及页面过渡、面板切换、折叠展开、流光状态或微交互设计/实现/审查时，遵循**官方组件能力驱动（Component Capability-Driven）**闭环（`需求 → 官方组件能力调研 → 官方演示选型 → 组件组合 → 业务适配 → 视觉验收`），按需读取：
1. 官方全量能力审计与产品映射：[motion-primitives-capability-audit.md](../../docs/design-system/motion-primitives-capability-audit.md)（33 个官方组件 × 92 个官方 Demo 变体与 11 个产品区域正向映射；原样复用位于 `src/components/ui/upstream/motion-primitives/`）。
2. 项目决策与 33 个模式目录：[motion-design Skill](../../.agents/skills/motion-design/SKILL.md)（含 `selection-guide.md`、`pattern-catalog.md`、`review-checklist.md`）。
3. 官方工程实现与性能规范：[motion-animate Skill](../../.agents/skills/motion-animate/SKILL.md) 与 [motion-docs Skill](../../.agents/skills/motion-docs/SKILL.md)（可调用 `motion` MCP 检索最新 `motion/react` 文档）。
4. 统一可执行参数：`src/lib/motion.ts` 与 `src/index.css`（`--motion-*`）。禁止引入 `Magic UI` / `Animate UI` / `Aceternity UI` / `framer-motion`。

## 前端分层职责与单向依赖边界（FSD 思想）

在不改变既有目录结构的前提下，严格遵循高内聚、低耦合、单向依赖与公共接口导出：

| 层级 | 目录 | 职责边界 | 允许依赖的下层 |
|---|---|---|---|
| **Tokens & 基础工具** | `src/lib/motion.ts`、`src/lib/utils.ts`、`src/index.css` | 动效 Token、官方 `shadcn/tailwind.css` 语义工具类与纯工具函数 | 仅外部库（`motion/react`、`clsx`、`tailwind-merge`） |
| **受保护上游资产（L3）** | `src/components/ui/upstream/` | 官方 `shadcn/ui` AI Elements 与移动端原语原始源码（`trace`/`collapsible`/`code-block`/`message`/`bubble`/`drawer`），受 `lint:governance` SHA-256 保护，默认禁止修改 | Tokens & 基础 UI（仅 CLI 路径解析） |
| **基础 UI 与动效原语（L2）** | `src/components/ui/`、`src/components/motion-primitives/` | 无业务语义的基础控件与审计通过的 MIT 动效原语（禁止向基础 UI 注入装饰性动效） | Tokens & 基础工具 |
| **通用复合与交互模式** | `src/components/patterns/`、`src/components/composite/` | 跨业务复用的高层交互模式与复合组件 | Tokens + 基础 UI + 上游资产 |
| **领域块与业务适配（L4）** | `src/features/*/adapters/`、`src/components/blocks/`、`src/components/workflow/`、`src/components/layout/` | 纯数据/事件业务适配层、AI 要素适配、表格块、流程视图、全局 Shell | Tokens + UI + 受保护上游资产 + Patterns/Composite |
| **业务特性与页面（L5）** | `src/features/`、`src/pages/` | 对话工作台、Workflow Studio、应用广场等完整业务闭环 | 所有下层公共接口；禁止跨 feature 循环依赖 |

## 页面与交互验收

- App Shell 不包含客户流程 ID、固定业务表单或完整 runtime 订阅；输入/结果由 DSL 驱动。四模式共享画布；Live/Replay 使用实际版本。
- 修改已有页面前阅读对应页面级设计契约，逐元素核对功能、字段、按钮、状态、数据和生命周期，不以截图或组件数量代替产品闭环。
- UI 改动提供真实浏览器 E2E、截图目视检查、错误/空/加载态及键盘可操作性；不新增 PoC 豁免。
- 新组件必须说明为什么现有 shadcn/Radix、AI Elements、assistant-ui 或已有 composite 不能满足需求；没有说明不得新增。
