# 数据真实性与演示数据治理

本文件规定业务数据、系统初始化数据、演示数据与测试资产的唯一分类、加载方式与环境边界；命令入口见 [OPERATIONS](OPERATIONS.md)，门禁见 [QUALITY](QUALITY.md)。目标是产品页面始终由真实接口与持久化数据驱动，而不是依靠预置数据营造功能完整的假象。

## 数据分类

| 类别 | 定义 | 允许内容 | 加载方式与环境 |
|---|---|---|---|
| 系统必要初始化数据 | 系统运行必需的结构与本地身份，不含业务演示内容 | 数据库 schema、DBOS 系统库、本地开发身份（`local-dev-user` / `local-end-user`）、默认模型供应商模板（真实厂商端点，不含示例模型清单） | 服务启动时自动初始化；本地身份仅 `NODE_ENV !== 'production'`；生产用户由 Workbench 委托身份提供 |
| 演示数据 | 用于展示/验收的示例业务对象与配置 | 3 个预设应用与工作流（`packages/workflow-dsl/src/presets`）、Sandbox 示例模型与 Skill（`apps/backend/src/modules/sandbox.fixtures.ts`） | 必须显式调用 `pnpm seed:demo` 或对应 `POST /api/applications/demo-seed`、`POST /api/sandbox/demo-seed`；仅非生产且 `AGENT_PROVIDER=sandbox`；生产与 Workbench 模式一律 403 拒绝 |
| 测试资产 | 自动化测试、Storybook、隔离 Sandbox 所需数据 | `tests/**`、`*.test.ts`、`*.stories.tsx`、`apps/agent-test-service`（内存 mock 系统与测试 Agent）、Sandbox 内置 mock 连接器 | 独立目录/服务管理，禁止被生产 app import；E2E 通过 global setup 显式加载，teardown 清理 |

## 强制规则

- **真实数据驱动**：管理端与用户端业务页面只从真实后端接口与持久化数据渲染；禁止硬编码示例列表、Mock 回退、`?? [示例数据]` 兜底或默认填充业务内容。表单初始值保持空白，仅保留协议枚举与数值参数等非业务默认。
- **空状态规范**：接口返回空数据时展示规范 Empty State（说明与下一步动作），不得自动写入或展示虚假数据。加载态、错误态、403 与空状态分离。
- **环境隔离**：`NODE_ENV=production` 强制 Workbench 模式；生产禁止 Sandbox 接口、演示种子、本地开发身份与自动清理。演示数据入口在服务端校验 `assertDemoDataAllowed()`，脚本侧同样拒绝生产环境。
- **显式按需加载**：读取接口不得在首次访问时自动写入演示模型、Skill、应用或工作流；演示数据只在显式调用 seed 入口时幂等写入。
- **测试资产独立**：测试、Storybook 与 Sandbox 数据保留在各自目录/隔离服务中，通过明确契约加载；不混入生产业务逻辑，不提交到生产数据库。
- **存量清理先确认归属**：清理脚本仅允许本地 PostgreSQL；删除前区分真实业务数据、系统初始化数据与演示/测试残留，保留系统初始化配置，清理演示预设与验收残留后可重新显式导入。

## 当前清单

| 数据项 | 类别 | 位置 | 加载/清理 |
|---|---|---|---|
| 预设应用与工作流（出库核算、需求评审、经营简报） | 演示数据 | `packages/workflow-dsl/src/presets` → `ApplicationsService.seedDemoPresets` | `pnpm seed:demo` / `POST /api/applications/demo-seed`；`pnpm env:clean` 清除 |
| Sandbox 示例模型与 Skill | 演示数据 | `apps/backend/src/modules/sandbox.fixtures.ts` → `SandboxService.seedDemoData` | `pnpm seed:demo` / `POST /api/sandbox/demo-seed`；`pnpm env:clean` 清除 |
| Sandbox 内置 mock 连接器 | 测试资产 | `apps/backend/src/modules/sandbox.fixtures.ts` | 仅 `AGENT_PROVIDER=sandbox` 时经受控接口暴露 |
| Agent 测试服务 mock 系统与测试 Agent | 测试资产 | `apps/agent-test-service/src` | 独立进程 4100 端口；生产禁用，禁止 backend/frontend import |
| 模型供应商默认模板 | 系统初始化 | `apps/backend/src/modules/models.service.ts` `DEFAULT_PROVIDERS` | Sandbox 模式空库时初始化；模型清单由用户配置或从供应商 API 同步 |
| 本地开发身份 | 系统初始化 | `apps/backend/src/modules/users.service.ts` | 仅非生产启动时幂等写入 |
| 单元测试 / Storybook / E2E 数据 | 测试资产 | 邻近 `*.test.ts`、`*.stories.tsx`、`tests/**` | 测试/构建期独立运行，不进入生产运行时 |

## 门禁与验证

- `pnpm lint:data`（[check-data-governance](../scripts/check-data-governance.mjs)）：校验本文件与规范索引、后端生产守卫与禁止自动种子、前端禁止演示硬编码/回退、脚本拒绝生产、测试服务隔离与 CI 配置；已纳入 `pnpm check:all`。
- 新增演示/测试数据必须说明归属类别、存放位置、加载入口与环境限制；PR 模板包含数据真实性确认项。
- 真实页面验收需在空库与显式导入演示数据两种状态下检查 Empty State 与真实渲染，不以 E2E 通过替代目视检查。
