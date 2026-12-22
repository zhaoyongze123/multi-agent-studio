# Multi-Agent Studio

企业级多 Agent 协作应用平台：以主 Agent 对话为入口、确定性 Workflow 为业务执行工具，提供流程配置、流式协作、按需拓扑、人审与产物交付。

- 管理端：工作流设计、发布、应用管理、运行与回放。
- 用户端：已发布应用、多轮对话、真实协作与业务结果。
- React + assistant-ui / NestJS + DBOS + PostgreSQL；生产 Workbench 适配与隔离 Sandbox 分离。当前为工程化 PoC，真实平台权限及生产部署仍需验收。

## 开发启动

Node >=24、pnpm 11.1.2、PostgreSQL。配置本地 .env（参考 .env.example）。

```bash
pnpm install
pnpm env:init
pnpm env:start
pnpm env:health
pnpm check:all
```

系统内置真实能力（模型、Skills、真实 MCP Connector、Agents、Workflows、Applications）定义在 `assets/native/`，不随服务启动自动写入，需显式执行 `pnpm bootstrap:native` 幂等安装/发布；无真实数据时页面展示 Empty State。可通过 `pnpm verify:native` 使用真实模型与真实工具完成端到端验收。资产分类与治理规则见 [DATA_GOVERNANCE](docs/DATA_GOVERNANCE.md)。

[工程知识地图](docs/README.md) · [产品](docs/PRODUCT.md) · [架构](docs/ARCHITECTURE.md) · [开发/部署](docs/OPERATIONS.md) · [Agent 开发入口](AGENTS.md)

开发遵循 Application-first / Upstream-first：优先复用完整成熟系统或子系统，领域适配、真实验收及淘汰重复实现。
