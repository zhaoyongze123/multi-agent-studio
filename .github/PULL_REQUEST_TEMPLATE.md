## 关联 Issue
Closes #

## 变更摘要
- 

## 自动化门禁与实测证据
- [ ] `pnpm check:all`（`typecheck` + `lint` + `lint:arch` + `lint:design` + `build` + `test`）
- [ ] `pnpm test:integration`（真实 PostgreSQL + DBOS + A2A 集成测试）
- [ ] `pnpm test:e2e`（如涉及前端交互变更，需附 Playwright 实测）

## 工程红线自检
- [ ] 未在 `packages/*` 引入 Node/DOM/框架依赖
- [ ] 未在 `apps/backend/src/runtime/` 硬编码客户业务流程或测试 Agent
- [ ] 未在生产代码中直接导入 `apps/agent-test-service`
- [ ] 未编造未在 `@basilos-ai/workbench-sdk` 证实的平台接口
- [ ] 未提交 `.env`、密钥或临时运行产物
