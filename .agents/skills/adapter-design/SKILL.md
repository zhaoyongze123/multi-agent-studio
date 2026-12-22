---
name: adapter-design
description: Design thin, testable adapters between domain protocols (NestJS REST/SSE, Multi-Agent runs, HITL, artifacts) and open-source UI runtimes without leaking business state machines or breaking part ordering.
---
# 薄适配层（Adapter）设计规范

修改协议适配前先读 [契约规范](../../../docs/CONTRACTS.md) 与 [前端规范](../../../apps/frontend/AGENTS.md)。

## 设计约束

1. **六大标准 Adapter 职责边界**：
   - `MessageAdapter`：后端结构化消息转 Runtime 格式。
   - `ThreadAdapter`：会话列表、切换、预热创建（单空会话复用）、重命名、删除。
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

## 官方契约核对（修改 Adapter / Chat 组件前必做）

assistant-ui 的 Adapter 不是“字段搬运”，每个字段与回调都被官方 Primitives/元素直接消费。修改前必须对照 `.agents/skills/assistant-ui-*/references/*.md` 逐项核对并补充契约级单测：

1. **附件契约**（`assistant-ui-runtime/references/adapters.md`、`types.md`、`assistant-ui-elements/references/aui-elements.md`）：
   - `Attachment.type` 必须按语义返回 `image` / `document` / `file`（官方 `useAttachmentSrc` 只在 `type === 'image'` 时渲染图片预览，全部标 `document` 会导致无预览）；
   - `status`、`content` 与 `send()` 返回值需满足官方 Composer/Attachment 元素读取方式。
2. **外部存储契约**（`assistant-ui-runtime/references/external-store.md`）：
   - `onNew` 必须在等待后端响应前把用户消息与助手占位写入外部 store（乐观更新），失败回滚；真实消息到达后按 `clientRequestId` 原地替换，避免重复与发送后空白；
   - `convertMessage`、`isRunning`、`isLoading` 需与官方 Thread 元素状态语义一致。
3. **错误出口契约**：附件/发送错误走统一出口（如 `composer.attachmentAddError` 事件或统一 toast 映射），不重复提示、不把技术错误原文暴露给用户。
4. **会话预热契约**：新会话态（点击「新建对话」/进入 `/apps/:appId/chat`）先预热创建唯一空会话并复用，发送前完成 SSE 连接，避免后端 `message.created` 在连接建立前发出而丢失。
5. 契约核对结论与测试证据写入 PR 描述；未逐项核对不得合并。
