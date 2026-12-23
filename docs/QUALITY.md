# 质量、安全与工程门禁

本文件规定验收证据及风险，不存储易过时的测试通过计数。实际 CI 状态以对应 commit 的 Actions 为准。

## 自动化与人工边界

| 检查 | 命令 / 权威入口 |
|---|---|
| 构建、类型、ESLint、架构、设计、治理、单测 | `pnpm check:all`（[package.json](../package.json)） |
| 模块边界 | `pnpm lint:arch` → [check-arch-boundaries](../scripts/check-arch-boundaries.mjs)；有限静态规则，不等于全 import 图证明 |
| 设计与源码资产 | `pnpm lint:design` → [check-design-system](../apps/frontend/scripts/check-design-system.mjs)；`pnpm lint:ui` → [check-official-ui](../scripts/check-official-ui.mjs) 检查官方 shadcn Skill/CLI 锁定、Registry 白名单、UI 依赖治理、组件来源清单 SHA-256 与重复/自研通用 UI；`pnpm lint:governance` → [check-governance](../scripts/check-governance.mjs) 检查知识地图、指令、JSON、上游 SHA-256 |
| 官方 UI 视觉基准 | `pnpm test:visual`（`E2E_VISUAL=1`，服务就绪）→ [official-ui-baseline](../tests/e2e/official-ui-baseline.spec.ts)；CI E2E 阶段启用视觉回归，基准图随仓库受版本控制 |
| Native 资产与数据真实性 | `pnpm lint:data` → [check-data-governance](../scripts/check-data-governance.mjs)；校验 System/User/Test 资产隔离、真实 MCP Connector 接线、禁止模拟实现与前端演示硬编码；`pnpm verify:native` 做真实模型/工具/输入/产物端到端验收，规则见 [DATA_GOVERNANCE](DATA_GOVERNANCE.md) |
| 真实 DBOS/PostgreSQL/A2A 集成 | `pnpm test:integration`，隔离数据库，断言真实计算、反馈、并发、恢复、唯一审批；不能只断言 HTTP 200/completed |
| 浏览器 | `pnpm test:e2e`（服务就绪），[tests/e2e](../tests/e2e)；`pnpm build:storybook`；前端目视验收见 [DESIGN](DESIGN.md) |
| PR | [ci.yml](../.github/workflows/ci.yml) 运行 [check-pr-governance](../scripts/check-pr-governance.mjs)，复用/自研/实际证据及 [前端 SOP](FRONTEND_WORKFLOW.md)（实际 diff 触发，基础 UI 变更需来源登记）；[CODEOWNERS](../.github/CODEOWNERS) 不自动启用审批或分支保护 |

不得删除断言、skip 失败、扩大豁免或削弱检查换取全绿。静态检查验证结构/部分规则，独立审查真实 diff 验证复用、事实来源和实际行为。PR 说明命令、环境、结果、链接、未运行和风险；报告区分真实基础设施、模拟 Agent、真实模型、Workbench 联调和生产，不用历史计数冒充当前结果。单人自检不能作为独立审批。GitHub required checks/review 需另核验实际设置。

## 风险驱动测试

- 共享 DSL、变量作用域、FEEL、事件归约、引用、消息 adapter 用 Vitest 纯契约正反例；破坏性改动检查旧历史/版本。
- 数据及执行：真实 PG 集成断言版本固定、运行/审批幂等、并行/重复 Session、崩溃恢复、SSE 缺口、只读意图与越权、恶意输入。测试 oracle 不复用被测业务判定。测试 fixture 与客户演示分离，禁止生产数据库。
- 数据真实性：空库与显式安装 System Assets 两种状态分别验收；业务页面不得出现硬编码示例/Mock 填充，无真实数据必须展示 Empty State；禁止 `builtin-mock` Connector、模拟工具结果与自动种子；内置应用必须通过真实模型、真实 MCP 工具、真实输入与可下载产物完成端到端验收。
- 产品：从零创建/发布/归档/删除、切换身份、会话、长流程、回放与异常恢复；移动端与暗色六视口、真实截图与对照，见 DESIGN。涉及热点记录可复现实验与基线，不虚报延迟/FPS。
- 参考实际测试入口：[integration](../tests/integration)、[e2e](../tests/e2e)、packages/**/src/*.test.ts 与各 app 邻近单测。CI 已配置不代表当下全绿；真实测试覆盖以用例和对应运行证据为准。

## 安全及生产红线

- Workbench SDK 验签/委托；服务端身份/角色、租户及对象级权限覆盖 Workflow/Run/Agent/Session/HumanTask/Artifact/消息和 SSE；禁止伪造 JWT、用应用 token 冒充用户或 persist 短期断言。测试身份仅隔离开发，生产 fail closed、禁止 Sandbox/seed/自动清理；未完整真实授权不开放客户数据。
- 参数化 SQL、Zod/Ajv、受限 FEEL、不可 eval；Agent 输出不可信，URL allowlist/SSRF、重定向/超时/体积、MIME、路径、XSS 与资源耗尽。自定义模型 URL 不可携带全局凭据；密钥服务端加密/保管，不下发浏览器，日志脱敏。
- 工作流版本不可变、事务/事件一致性、幂等与 Session 锁按 [Execution reliability](contracts/execution-reliability.md)。外部远端未知结果不得自动重试副作用。生产 CORS、来源白名单、限流、配置校验、健康检查、取消和退出；正式迁移与双库备份/恢复演练。单实例演示直到跨实例锁、授权及恢复验证。
- 不提交 .env、.env.local、.runtime、node_modules、dist、test-results、截图客户数据/凭证；依赖变动同步 lockfile 与许可证/安全审查。未接入的扫描或 ACL 能力标明限制，不冒充 CI 保障。
