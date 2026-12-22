# Native Agent Runtime 三层架构与依赖边界

> 职责：确立 L1（产品与业务平台）、L2（平台集成与适配层）、L3（OpenAI Agents SDK）的严格分层边界，防止 L2 退化为第二套自研 Agent 框架。

## 1. 三层架构职责

- **L1 · 产品与业务平台（`apps/frontend`、`apps/backend/src/modules`、`packages/*`）**：
  - 负责 Agent Studio、Playground、Workflow Studio、Chat Workspace、Artifact 管理、用户/租户权限（RBAC）与配置管理。
  - 只面向统一的 `AgentProvider` 契约与领域事件协议，不直接耦合具体 SDK 内部实现细节。
- **L2 · 平台集成与适配层（`apps/backend/src/runtime/agent/native/`）**：
  - 只负责连接业务与 SDK：`AgentProvider`、`AgentFactory`、`EventAdapter`、`SessionStore`、`ArtifactStore`、`ResourcePolicy`。
  - 职责严格限定为：配置转换 → 资源鉴权与 `Manifest` 装配 → 调用 SDK `Runner` → 事件归一化 → 产物原件导出与注册。
- **L3 · OpenAI Agents SDK（`@openai/agents-core` / `@openai/agents-openai`）**：
  - 唯一 AI 执行底座，负责 `Runner` 推理与工具循环、`SandboxAgent`、`Skills`、Function Tools / MCP、`Session` 语义、`Snapshot`、流式事件、`AbortSignal` 与 `Local` / `Docker` 沙箱生命周期。

## 2. L2 适配层工程红线

1. **禁止自研执行循环**：L2 不得维护模型多轮推理循环、工具调用分发器或自定义流式协议解析器。
2. **禁止 Prompt 拼接式 Skills**：不得恢复 `composeAgentInstructionsWithSkills()` 式的全量 Markdown 拼接，必须使用 SDK `skills()` 按需发现与工作区物化。
3. **禁止预览文本替代原件**：跨 Agent 传递文件必须通过 `ArtifactStore` 鉴权注入原始字节到目标 `Manifest`，严禁将 `previewText` 或 Base64 塞入模型上下文。
4. **先查清单再建设**：新增任何 Agent 执行能力前，必须先核对 [CAPABILITIES.md](CAPABILITIES.md)；SDK 已原生提供的能力直接复用，仅在平台语义缺失时在 L2/L1 做薄适配或平台建设。
5. **测试隔离保留**：`apps/agent-test-service` 仅作为自动化测试与外部协议联调服务，生产代码严禁导入。
