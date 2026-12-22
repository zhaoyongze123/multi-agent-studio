# OpenAI Agents SDK 原生能力清单（v0.23.2）

> 职责：声明 `@openai/agents-core@0.23.2` 已提供的原生能力，并严格区分“已在 PoC 中实测验证”与“SDK 提供但尚未实测（不得视作已交付）”。

## 1. 已实测确认（Verified in PoC）

以下能力均已在 [PoC 验证工程](../../../examples/native-agent-poc/README.md) 中通过真实 `deepseek-flash` 模型及真实本地/Docker 沙箱实测：

| 能力域 | SDK API | 实测覆盖场景 |
|---|---|---|
| Agent 与执行循环 | `Agent`、`SandboxAgent`、`Runner` | 01–09 |
| 工作区配置与文件注入 | `Manifest`、`file()`、`dir()` | 01–09 |
| 内置沙箱工具 | `filesystem()`、`shell()`（工具名 `exec_command`、`apply_patch`） | 01–09 |
| 原生 Skills 延迟加载 | `skills()`、`localDirLazySkillSource()`、`load_skill` | 02、09 |
| 业务 Function Tool 共存 | `tool()`（Zod 参数校验） | 03 |
| 自主多 Agent 协作 | `agent.asTool()` + 独立 `runConfig.sandbox` | 04 |
| 会话上下文管理 | `MemorySession`（结构化历史读写） | 06 |
| 本地与容器沙箱后端 | `UnixLocalSandboxClient`、`DockerSandboxClient`（`networkMode: 'none'`） | 01–09 |
| 沙箱快照与状态恢复 | `serializeSessionState()`、`deserializeSessionState()`、`resume()` | 05 |
| 流式事件与取消 | `stream: true`（`raw_model_stream_event`、`run_item_stream_event`）、`AbortSignal` | 08 |
| 跨沙箱二进制原件读写 | `session.readFile()`（返回 `Uint8Array`）+ `Manifest` 注入 | 07、09 |
| MCP Streamable HTTP | `MCPServerStreamableHttp` 工具发现与 `callTool` 生命周期 | `mcp-integration.test.ts` |
| 生产主链路与故障恢复 | `NativeAgentProvider` 闭环、`AgentProviderRouter`、`conversation_wakeups`、`fault-recovery.test.ts` | `fault-recovery.test.ts` |

## 2. SDK 提供但尚未实测（Unverified — 不得视作已交付）

以下能力在 `0.23.2` 类型声明中存在，但**尚未在本项目环境中完成真实模型/故障注入验证**，在对应专项验证通过前不得直接宣称生产可用：

- **DeepSeek Thinking Mode + Tool Calling**：`thinking` 开启时跨工具轮次 `reasoning_content` 历史传递与稳定性（当前生产与 PoC 均显式禁用 thinking）。
- **Context Compaction**：`compaction()` 在 OpenAI Responses API 之外（如 DeepSeek Chat Completions）的长上下文压缩行为（虽然 `01` 探针中 `Capabilities.default()` 短对话未报错，但未触发真实压缩）。
- **`RunState` 跨进程中断恢复**：在模型推理/工具执行任意中间时刻崩溃后，结合 DBOS Step 重放的无损续跑。
