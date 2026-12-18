# 开发、演示环境与部署运维规范

## 1. 固定本地开发与演示环境

| 服务 | 固定地址 | 端口 | 说明 |
| :--- | :--- | :--- | :--- |
| 前端工作台 | `http://127.0.0.1:5175` | `5175` | Vite `--strictPort` 固定端口 |
| 后端服务 | `http://127.0.0.1:3100` | `3100` | NestJS + DBOS |
| A2A 测试服务 | `http://127.0.0.1:4100` | `4100` | 仅用于本地测试与演示 |
| PostgreSQL | `127.0.0.1:5432` | `5432` | 本地 PG16 / 生产 PG17 |

常用管理命令（由 [demo-env.mjs](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/scripts/demo-env.mjs) 提供）：
- `pnpm env:init` / `pnpm env:start` / `pnpm env:stop` / `pnpm env:restart` / `pnpm env:health` / `pnpm env:logs` / `pnpm env:clean`
- `pnpm env:clean` 仅作用于本地 PostgreSQL：清理验收残留的对话、运行、产物、测试应用与测试流程，保留 3 个正式种子应用/流程；`pnpm test:e2e` 通过 Playwright global teardown 自动清理本轮新增数据，不触碰运行前已有记录。

## 2. 数据库初始化与备份

- 业务库 `multi_agent_studio` 与 DBOS 系统库 `multi_agent_studio_dbos` 共用 PostgreSQL 实例但逻辑隔离。
- 升级或迁移前必须对 PostgreSQL 执行一致性逻辑备份（`pg_dump`），禁止直接拷贝运行中的数据目录。

## 3. 容器化部署基线

- 使用根目录 [docker-compose.yml](file:///Users/mac/项目/意谱科技/workbench-app-source/multi-agent-studio/docker-compose.yml) 启动 `postgres:17-alpine` 与 `backend` 容器；生产环境严禁启用 `agent-test-service`（`--profile app` 仅按需开启）。
- 健康检查：`GET /api/health` 校验数据库连通性并返回 `{ ok: true, db: 'connected' }`。

## 4. 独立真实 Agent SDK 模式（本地或隔离演示）

在本地未跟踪的 `.env` 中配置，切勿提交真实 Key：

```dotenv
AGENT_TEST_RUNTIME=agents-sdk
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
DEEPSEEK_API_KEY=你的本地密钥
```

运行 `pnpm dev:test-agent`（或重启已有演示环境），通过 `GET http://127.0.0.1:4100/health` 确认 `runtime: agents-sdk`；Studio 从既有 A2A Agent 目录刷新后，使用 `sdk-outbound-analysis-agent`、`sdk-risk-review-agent` 和 `sdk-supervisor-agent` 配置流程。向分析 Agent 提供测试批次，例如 `BATCH-2026-001`，检查流式文本、真实工具状态和报告产物。主管只输出编排决策，Studio 负责实际派发。

将 `AGENT_TEST_RUNTIME` 改回 `direct-model` 并重启即可恢复原测试模式。真实 DeepSeek 调用消耗供应商额度；仅发送模拟数据，不得使用客户真实数据。此服务绝不进入生产部署。
