# OpenAI Agents SDK v0.23.2 实测验证证据

> 职责：汇总 `examples/native-agent-poc` 全部 9 个实测场景（POC-A、POC-B、POC-C）在真实 `deepseek-flash` 模型与真实 Docker 沙箱下的可复现运行证据。

- **验证基准**：`@openai/agents-core@0.23.2` + `@openai/agents-openai@0.23.2`
- **验证模型**：`deepseek-flash`（`https://api.deepseek.com`，非思考模式）
- **验证容器镜像**：`python:3.14-slim`（`DockerSandboxClient`，`networkMode: 'none'`）
- **验证日期**：2026-12-22
- **PoC 入口**：[examples/native-agent-poc/README.md](../../../examples/native-agent-poc/README.md)

## 实测矩阵（9 / 9 通过）

| 场景 ID | 验证范围 | 状态 | 实测耗时 | 关键观测证据 |
|---|---|---|---|---|
| `01-basic-sandbox` | `SandboxAgent` + `Manifest` + `filesystem()` / `shell()` | PASS | 4655ms | 生成 `outputs/summary.json` 并校验数值与 SHA-256；`Capabilities.default()` 探针通过 |
| `02-capabilities-and-skills` | `skills()` + `localDirLazySkillSource` + 脚本执行 | PASS | 7033ms | 触发 `load_skill` 与 `exec_command` 运行 `calc_tax.py`，产出含 `audit_rule_version: "2026-Q4"` 的 `audit.json` |
| `03-sandbox-with-function-tools` | 沙箱能力与业务 `tool()` 共存 | PASS | 3132ms | `lookup_exchange_rate` 与沙箱文件工具协同生成 `outputs/cny_invoice.json` |
| `04-agents-as-tools` | Coordinator + 两个隔离子 `SandboxAgent`（`asTool()`） | PASS | 11145ms | 两个子 Agent 拥有独立 `workspaceRootPath`，协作输出完整统计 |
| `05-resume-and-snapshot` | Snapshot + 状态序列化 + `resume()` | PASS | 3440ms | 销毁 Turn 1 会话后通过 `deserializeSessionState` + `resume` 续写 `checkpoint.txt` |
| `06-multi-turn-session` | `MemorySession` 多轮上下文恢复 | PASS | 3003ms | 持久化 9 条结构化历史，第二轮无需重复即找回 `AUDIT-TOKEN-9472` |
| `07-docker-sandbox` | `DockerSandboxClient` 隔离与 `Uint8Array` 回读 | PASS | 16896ms | `networkMode: 'none'` 容器产出 `outputs/docker_ok.txt`（24B，SHA-256 已校验） |
| `08-stream-events-and-abort` | 结构化流式事件与 `AbortSignal` 取消 | PASS | 1282ms | 捕获 `raw_model_stream_event`（76 条）与 `run_item_stream_event`，`AbortSignal` 正常中断 |
| `09-multi-agent-artifacts` | **POC-C**：双 Docker 容器二进制原件传递与 ACL | PASS | 22360ms | 容器 A（`d6ef516ff559`）产出 `.json`/`.csv`/`.xlsx`（1639B）并销毁；未授权 Agent C 被拒绝；容器 B（`3098f9e99199`）注入后 3 个文件 SHA-256 逐字节一致，并衍生 `report.md` 与 `report.pdf`（1210B） |

## 复现命令

```bash
pnpm --filter @studio/native-agent-poc poc:all
```

## 后端 Native Runtime 工程验收（PR 2–PR 9）

- **全仓门禁**：`pnpm check:all` 通过（`build`、`typecheck`、`lint`、`lint:arch`、`lint:design`、`lint:governance`、`test` 57 个测试文件 / 202 个测试全部通过）。
- **新增 L2 单元测试覆盖**：
  - `event-adapter.test.ts`（流式 DSML 协议拦截、`usage` 聚合、取消/超时错误分类）
  - `native-agent.provider.test.ts`（SDK `Runner` 执行、`outputSchema` 校验、`cancelRunTasks`）
  - `native-main-agent.adapter.test.ts`（主 Agent 工具循环、`<!--FOLLOWUPS:[...]-->` 提取）
  - `sandbox-manager.test.ts`（路径穿越拦截、敏感环境清洗、并发槽位上限、`UnixLocalSandboxClient` 资源回收）
  - `session-store.test.ts`（`PostgresSdkSession` 契约、`NativeSessionStateStore`、副作用恢复分类）
  - `capability-assembler.test.ts`（`filesystem`/`shell`/`skills` 装配、防密钥泄漏 `OutputGuardrail`、`MCPServer` 生命周期）
  - `artifact-storage.service.test.ts`（二进制原件 SHA-256、ACL 拒绝、血缘、`Manifest` 注入与清理）
  - `native-artifacts.controller.test.ts`（下载/元数据权限校验）
  - `multi-agent-orchestrator.test.ts`（`asTool()` 自主多 Agent 协作）
- **真实模型冒烟**：`NativeMainAgentAdapter.runTurn` 在 `deepseek-flash` 上触发 `start_workflow_demo` 工具并返回真实 Token 统计（`totalTokens: 1061`）。

## 生产主链路与边界实测（v1.0 收口）

- **POC-D 故障恢复与幂等**：`fault-recovery.test.ts` 验证模型执行崩溃后自动回收沙箱、外部写副作用分级恢复策略及跨沙箱二进制原件注入。
- **真实 MCP 联调**：`mcp-integration.test.ts` 启动本地 Streamable HTTP MCP Server，验证 `MCPServerStreamableHttp` 工具发现（`tools/list`）、`tools/call` 与连接关闭。
- **真实 PG + DBOS 集成与 Playwright E2E**：在开启 Native Runtime 下通过 `pnpm test:integration`（4 文件 / 25 测试）与 `pnpm test:e2e`。
