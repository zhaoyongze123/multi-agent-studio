# 本地开发与部署

当前仓库命令以 [package.json](../package.json)、[demo-env.mjs](../scripts/demo-env.mjs)、[.env.example](../.env.example)、[docker-compose.yml](../docker-compose.yml) 为准。Node >=24、pnpm 11.1.2、PostgreSQL；先配置本地未跟踪 .env（连接账户按实际环境）。

```bash
pnpm install
pnpm env:init
pnpm env:start
pnpm env:health
pnpm check:all
pnpm test:integration
pnpm test:e2e
```

| 服务 | 本地地址 |
|---|---|
| 前端 | http://127.0.0.1:5175 |
| 后端 | http://127.0.0.1:3100 |
| A2A Sandbox 测试服务 | http://127.0.0.1:4100 |
| PostgreSQL | 127.0.0.1:5432 |

`pnpm env:stop/restart/logs/health` 管理演示环境；`pnpm dev:frontend`、`pnpm dev:backend`、`pnpm dev:test-agent` 可独立调试；`pnpm env:clean` 仅用于本地数据库，清空验收/演示残留（含演示预设与 Sandbox 示例配置），数据清理前核对环境与范围，不在生产运行。E2E 全局 setup/teardown 使用隔离测试数据；不将运行产物提交 Git。

演示数据必须显式按需加载：`pnpm seed:demo` 调用 `POST /api/applications/demo-seed` 与 `POST /api/sandbox/demo-seed`，仅允许非生产且 `AGENT_PROVIDER=sandbox`；服务启动与读取接口不会自动写入演示数据，空库页面展示 Empty State。`NODE_ENV=production` 时禁止 Sandbox、演示种子、本地开发身份与自动清理；数据分类与边界见 [DATA_GOVERNANCE](DATA_GOVERNANCE.md)。

## Provider 与部署

- `AGENT_PROVIDER=workbench`：使用正式 Workbench 接口，凭据只保存在服务端；未配置/未授权即拒绝，无 Sandbox 自动回退。
- `AGENT_PROVIDER=sandbox`：独立测试服务；确定性 direct-model 或可选 Agents SDK 模式（实际允许值核对 test-service 配置）。DeepSeek base URL、model、key 由环境配置，只使用合成数据，外部调用消耗额度。
- Compose PostgreSQL 17，backend 属 app profile，agent-sandbox 属 sandbox profile；生产禁止启用 sandbox。开发脚本与容器环境不等同生产就绪。真实健康检查、网关/域名、TLS、权限、日志与正式平台联调另行验证。
- 业务库 multi_agent_studio / DBOS system 库 multi_agent_studio_dbos 分离；初始本地 schema/bootstrap，正式迁移使用 `pnpm --filter @studio/backend db:generate` 生成并评审，按部署流程应用；升级前备份两库、验证可恢复、处理活跃 DBOS workflow（不跨不兼容 step 序列恢复），不手改 DBOS 内表。
- 故障排查：env:health → 对应服务 logs → 真实 HTTP health/Provider 配置 → PostgreSQL/DBOS 与 Run/会话 correlation ID；未知远端副作用先对账，不自动重跑。生产限制见 [QUALITY](QUALITY.md)。
