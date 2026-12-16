# ADR 0002: 成熟能力复用原则与自动化工程门禁

- **状态**：已采纳
- **日期**：2026-12-16

## 背景

Multi-Agent Studio 虽处于工程化 PoC 阶段，但目标是持续演进为企业级生产产品，必须防止重复造轮子、依赖膨胀、前后端契约漂移以及测试逻辑渗透到生产代码。

## 决策内容

1. **建立 4 级成熟能力复用清单**：强制在开发前依次核查本项目已有实现、已引入框架、OA/Workbench 团队资产与主流开源生态。
2. **自动化架构边界门禁（`pnpm lint:arch`）**：通过 `scripts/check-arch-boundaries.mjs` 静态强制检查：
   - `packages/*` 零 Node/DOM/框架耦合；
   - `apps/backend/src/runtime/` 零客户业务硬编码；
   - 生产源码零引入 `apps/agent-test-service`；
   - 前端零引入 Ant Design / Semi Design / FlowGram。
3. **自动化 UI 设计规范门禁（`pnpm lint:design`）**：参考 `oa-approval` 的 `check-design-system.mjs`，强制校验语义 Token 与组件复用，所有临时豁免必须逐文件登记原因。
4. **统一 CI 门禁（`.github/workflows/ci.yml`）**：在真实 `postgres:17-alpine` 容器上执行 `check:all` 与 `test:integration`。
