# OpenAI Agents SDK 官方来源与锁定版本

> 职责：记录后端 Native Agent Runtime 依赖的 OpenAI Agents SDK 上游来源、锁定版本、导出入口与升级约束。

- **上游仓库**：`https://github.com/openai/openai-agents-js`
- **上游标签**：`v0.23.2`
- **锁定安装包**：
  - `@openai/agents-core@0.23.2`
  - `@openai/agents-openai@0.23.2`
- **许可证**：MIT
- **登记日期**：2026-12-22

## 关键导出入口

| 导入路径 | 主要职责 |
|---|---|
| `@openai/agents-core` | `Agent`、`Runner`、`tool`、`MemorySession`、流式事件与 `RunState` |
| `@openai/agents-core/sandbox` | `SandboxAgent`、`Manifest`、`Capabilities`、`filesystem`、`shell`、`skills`、`file`、`dir` |
| `@openai/agents-core/sandbox/local` | `UnixLocalSandboxClient`、`DockerSandboxClient`、`localDirLazySkillSource` |
| `@openai/agents-openai` | `OpenAIChatCompletionsModel`（OpenAI-compatible / DeepSeek 适配） |

## 升级与治理规则

- 禁止在未更新本清单和实测验证的前提下升级 SDK 主/次版本，或引入与 SDK 执行循环重叠的自研框架。
- 每次升级或扩展新能力，必须重新运行 [PoC 验证工程](../../../examples/native-agent-poc/README.md) 并同步更新以下文档：
  - [CAPABILITIES.md](CAPABILITIES.md)：SDK 原生能力清单（区分已实测与未实测）
  - [API-MAPPING.md](API-MAPPING.md)：SDK 与平台 API 映射及生产化边界
  - [ARCHITECTURE.md](ARCHITECTURE.md)：L1 / L2 / L3 三层职责与依赖边界
  - [VERIFICATION.md](VERIFICATION.md)：9 个实测场景运行证据
