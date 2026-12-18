# ADR 0006: 隔离真实 Agent SDK 测试运行时

- 状态：实施、待远端 CI 与真实模型供应商验收
- 日期：2026-12-18
- 关联：#57

## 决策

保留 `apps/agent-test-service` 作为独立 A2A 服务，新增 `AGENT_TEST_RUNTIME=agents-sdk`；默认 `direct-model` 不变。使用 OpenAI Agents SDK 的 `@openai/agents-core@0.23.2`（Agent、Runner、tool）与 `@openai/agents-openai@0.23.2`（OpenAIChatCompletionsModel），通过现有 OpenAI 客户端接入 DeepSeek OpenAI 兼容 Chat Completions。包锁定于独立测试 workspace，SDK 的 Zod 4 peer 不改变共享契约的 Zod 3。上游 MIT 许可；复用实际安装版本类型、实现和锁文件，不引入 realtime 或第二套流程引擎。

Studio 的 DBOS、A2A Adapter、DSL、事件 reducer 和前端均不引入 SDK。SDK 只负责单个 Agent 内部的模型/工具循环，Supervisor 的成员分派、并行、会话身份、超时、重试与恢复仍由 Studio 负责。工具仅由服务端预置注册，使用现有隔离业务 Mock（读批次、计算差异率、生成 Markdown）；Run ID 由服务注入，不由模型决定。动态注册的 Agent 不获得任意工具权限。

## 可靠性与边界

- 继续复用 A2A status/text/tool/artifact 及结构化终态契约。每个调用保留真实工具 call ID；SDK 自带循环而非手写 while。
- SDK 标准非 strict JSON Schema 调用兼容 DeepSeek；工具入参再用 Zod strict 校验。原生 DeepSeek endpoint 关闭 thinking，避开跨工具轮次 reasoning history 的供应商特定契约。
- 复用现有 URL 安全检查、禁止重定向、密钥隔离；关闭 SDK tracing，模型客户端禁自动重试。限制 6 个模型轮次、12 次工具调用、单次模型调用 60 秒、总运行 120 秒，并遵守任务取消信号。
- 上游兼容供应商时可能容忍无 finish_reason，薄模型子类只检查终态且转发真实文本 delta，截断流不进入工具执行。不是第二套 SSE 解析器。
- 旧业务 fixture 继续存在，以便可重复回归；SDK 模式禁用其旧直调模型的附加汇报，新的 SDK Agent 卡仅在启用时注册。缺少密钥的真实 Agent 明确失败，不伪造推理。
- 真实 SDK + 本地可控模型 HTTP 合约自动化通过不等于实际 DeepSeek 云端可用，更不等于 Workbench 联调。保留原测试模式以保证可重复；关闭配置即可回滚，不涉及 DB 迁移。
