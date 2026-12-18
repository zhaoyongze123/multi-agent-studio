# ADR 0005: 引入 assistant-ui ExternalStoreRuntime、Message Parts 投影与多格式文件预览

- **状态**：已定版（实施中）
- **日期**：2026-12-17
- **替代 / 修正**：修正 [ADR 0004](./0004-dual-portal-and-conversation-domain.md) 中暂不引入 `@assistant-ui/react` 的决定。

## 背景

在完成用户端对话工作台与 `TabbedSideWorkspace` 后，审计发现手写消息滚动容器（`MessageScroller`）、输入框与字符串拼接式汇报（`buildBusinessNarrative`）存在以下结构性问题：
1. 通用聊天基础设施重复自研；
2. 缺乏结构化 `Message Parts` 投影模型，难以独立呈现多 Agent 并行流式输出、工具调用、人工介入与最终业务结果；
3. 业务视图与开发者调试视图未分离，`ExecutionInspector` 直接向业务用户暴露原始 JSON、Session Code 与内部 Node ID；
4. `ArtifactViewer` 仅支持纯文本 `<pre>` 展示，缺少 Markdown、JSON 结构化树、CSV/Excel 表格、PDF 分页与图片缩放预览。

## 决策内容

1. **采用 `@assistant-ui/react` 的 `useExternalStoreRuntime`**：
   - 将现有 TanStack Query 会话消息、Zustand `useRuntimeStore`（实时 `RunSnapshot`）及 `POST /api/runs/:runId/cancel` 桥接至 `AssistantRuntimeProvider` + `ThreadPrimitive` + `ComposerPrimitive`。
   - 保持后端 `ExecutionEvent`、SSE 与 `RunSnapshot` 契约稳定，不引入第二套后端聊天运行时。
   - 淘汰并删除自研 `MessageScroller.tsx`。
2. **建立独立的 `Message Projection` 层（`run-activity-projection.ts`，#55 淘汰无生产消费者的旧投影）**：
   - 将 `MessageDto` + `RunSnapshot` + `WorkflowDSL` + `HumanTaskDto[]` 投影为具备稳定标识的 `MessagePart[]`（`text`、`subagent`、`tool`、`progress`、`artifact`、`human_task`、`error`、`result`），淘汰 `buildBusinessNarrative` 字符串拼接。
3. **统一多格式文件预览体系（`FilePreviewRenderer.tsx`）**：
   - 复用 `streamdown`（Markdown）、`xlsx` + `DataTable`（CSV/Excel）、`pdfjs-dist`（PDF 分页）、原生 `<img>`（图片缩放）与结构化 JSON 树，支持「预览 / 源码」切换并充分利用工作区高度。
4. **严格分离业务视图与开发者视图**：
   - 用户端 `TabbedSideWorkspace` 中的 `ExecutionInspector` 默认使用 `viewMode="business"`（仅展示业务摘要、关键字段、状态、产物与人工确认），管理端保留 `viewMode="developer"` 完整诊断能力。
