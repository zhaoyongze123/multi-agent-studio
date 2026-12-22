# Workbench SDK 模型管理扩展契约（建议）

当前 `@basilos-ai/workbench-sdk`（以仓库 `WorkbenchSdkLike` 接口核验）仅提供应用令牌获取（`getApplicationToken`）、契约发布（`publishContract`）与网关请求验签（`verifyGatewayRequest`），尚未包含平台模型管理接口。

为使 Multi-Agent Studio 在 **Workbench 生产模式** 与 **Sandbox 开发模式** 下使用统一模型接口，建议后续 Workbench SDK 扩展以下只读/运行契约（具体命名以 SDK 规范为准）：

| 建议接口 | 职责 | 契约说明 |
|---|---|---|
| `models.list()` | 获取当前租户/用户可用模型列表 | 返回 `ModelDefinitionDto[]`（不含供应商 API Key） |
| `models.get(modelId)` | 获取单个模型详细配置与上下文限制 | 返回 `ModelDefinitionDto` |
| `models.getCapabilities(modelId)` | 获取模型真实能力声明 | 返回 `{ vision, tools, reasoning, structuredOutput }` |
| `models.test(modelId)` | 触发平台侧模型连通性与能力校验 | 返回 `{ ok, latencyMs?, message }` |
| `agents.run(options)` | 透传运行时模型选择与参数 | 接收 `modelOptions?: { modelId, reasoningEffort, enableVision, temperature, maxTokens }` |

## 安全边界
- 供应商 API Key 与企业凭证始终由 Workbench 平台或服务端环境变量保管，**严禁下发至前端浏览器**。
- 模型的多模态视觉（`vision`）与深度思考（`reasoning`）属于**模型自身真实能力声明**，前端仅可针对具备对应能力的模型启用/调节参数。
