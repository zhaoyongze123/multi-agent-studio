# Native SandboxAgent PoC (`@openai/agents-core@0.23.2`)

PR 1 独立 PoC 工程，用于在不改动生产后端与前端的前提下，验证锁定版本 `@openai/agents-core@0.23.2` + `@openai/agents-openai@0.23.2` 与 `deepseek-flash` 的真实运行兼容性。

## 环境前提

- Node.js `>= 24.0.0`
- Python 3（`UnixLocalSandboxClient` 默认 `fileIOProtection` 依赖宿主 Python 3）
- 仓库根目录 `.env` 中配置 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`
- 可选：Docker daemon（用于 `07-docker-sandbox`；未启动时自动标记 `skipped`）

## 运行命令

```bash
pnpm --filter @studio/native-agent-poc typecheck
pnpm --filter @studio/native-agent-poc poc:all
```

单场景运行：

```bash
pnpm --filter @studio/native-agent-poc poc:basic
pnpm --filter @studio/native-agent-poc poc:capabilities
pnpm --filter @studio/native-agent-poc poc:tools
pnpm --filter @studio/native-agent-poc poc:agents-as-tools
pnpm --filter @studio/native-agent-poc poc:resume
pnpm --filter @studio/native-agent-poc poc:session
pnpm --filter @studio/native-agent-poc poc:docker
pnpm --filter @studio/native-agent-poc poc:stream
pnpm --filter @studio/native-agent-poc poc:artifacts
```

## 实测结果矩阵（2026-12-22 · `deepseek-flash` · `0.23.2`）

| 场景 | 状态 | 实测耗时 | 核心验证结论 |
| --- | --- | --- | --- |
| `01-basic-sandbox` | PASS | 4655ms | `Manifest` 注入 + `filesystem()` / `shell()` + `Capabilities.default()` 探针通过 |
| `02-capabilities-and-skills` | PASS | 7033ms | `localDirLazySkillSource` + `load_skill` + `exec_command` 执行 `calc_tax.py` 与 `rules.md` |
| `03-sandbox-with-function-tools` | PASS | 3132ms | 业务 `tool()`（`lookup_exchange_rate`）与 Sandbox 工具共存 |
| `04-agents-as-tools` | PASS | 11145ms | Coordinator 通过 `asTool()` 调度两个隔离工作区 `SandboxAgent` |
| `05-resume-and-snapshot` | PASS | 3440ms | `serializeSessionState` / `deserializeSessionState` / `resume` 跨会话恢复工作区 |
| `06-multi-turn-session` | PASS | 3003ms | `MemorySession` 持久化 9 条结构化历史并跨轮恢复上下文 |
| `07-docker-sandbox` | PASS | 16896ms | `DockerSandboxClient`（`networkMode: 'none'`）隔离执行 + `Uint8Array` 原件回读与 SHA-256 校验通过 |
| `08-stream-events-and-abort` | PASS | 1282ms | 结构化流式事件（`raw_model_stream_event` + `run_item_stream_event`）与 `AbortSignal` 取消 |
| `09-multi-agent-artifacts` | PASS | 22360ms | **POC-C**：双 Docker 容器隔离（`networkMode: 'none'`）、`.xlsx`/`.csv`/`.json` 原件零 Base64 跨沙箱传递（SHA-256 逐字节一致）、容器 A 销毁后产物持久化、未授权 Agent C ACL 拒绝、Agent B 衍生 `report.md` + `report.pdf` |
