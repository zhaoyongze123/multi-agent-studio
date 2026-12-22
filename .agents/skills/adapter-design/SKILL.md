---
name: adapter-design
description: Design thin, testable adapters between domain protocols (NestJS REST/SSE, Multi-Agent runs, HITL, artifacts) and open-source UI runtimes without leaking business state machines or breaking part ordering.
---
# 薄适配层（Adapter）设计规范

修改协议适配前先读 [契约规范](../../../docs/CONTRACTS.md) 与 [前端规范](../../../apps/frontend/AGENTS.md)。

## 设计约束

1. **六大标准 Adapter 职责边界**：
   - `MessageAdapter`：后端结构化消息转 Runtime 格式。
   - `ThreadAdapter`：会话列表、切换、延迟创建、重命名、删除。
   - `AttachmentAdapter`：附件上传、读取、删除与草稿恢复。
   - `CommandAdapter`：发送、停止回合、追问、业务执行与幂等控制。
   - `EventProjector`：SSE 按 `seq` 去重合并、断线重连、终态恢复与反向唤醒。
   - `RunAdapter`：Workflow Run 独立状态、协作轨迹、按 Run 定位拓扑与产物。
2. **有序结构化消息映射**：
   - 严格保持后端 `parts[]` 原始顺序与稳定 ID（`messageId`、`partId`、`toolCallId`），禁止把所有文本拼到前面、工具堆到末尾。
   - **展示投影与复制文本投影彻底分离**（`copy-text.ts` 独立生成复制文本）。
   - 非标准业务分片（`workflow_call`、`artifact`、`citation`、`structured_result`、`business_entity`、`error`）使用框架官方支持的扩展 part 机制，不伪造未定义 part 类型。
3. **生命周期解耦**：聊天回合（turn）与异步 Workflow Run 生命周期必须分离；取消聊天生成不等同于取消后台工作流，工作流完成后可反向唤醒主对话。
4. **纯函数可单测**：Adapter 核心转换逻辑不依赖 DOM/组件树，必须配齐正反例单元测试。
