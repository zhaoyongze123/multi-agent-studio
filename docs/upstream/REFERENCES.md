# 纯净上游参考工程基准（Admin + Chat + ExternalStore Runtime）

> 职责：锁定本仓前端双宿主架构所对齐的三个纯净上游参考基准、版本与能力边界，作为后续开发、扩展与验收对照基线。

## 基准清单

| 基准 | 上游来源与锁定 Commit | 职责定位 | 裁剪与接入原则 |
|---|---|---|---|
| **基准 A：管理端完整应用** | `satnaing/shadcn-admin` `v2.2.1` (`de00d9aecf83d50a2aba9770fdf25c4811b39281`) | 管理端应用壳、文件式路由、布局、导航、搜索、主题、DataTable、Users、Settings、Dashboard | 独立构建实测 461ms 通过；剔除 `@faker-js/faker`、赞助商、无后端接口的 Invite/Delete/BulkActions；接入真实 NestJS API 与三级权限 |
| **基准 B：Chat 完整应用** | `assistant-ui/assistant-ui` (`239b840e6f2360eaec4ee46efd7c92ce5f146319`) `templates/default/app/assistant.tsx` + `thread.aui.tsx` | 用户端 Chat 应用装配（`AssistantRuntimeProvider → SidebarProvider → ThreadListSidebar + SidebarInset → header + Thread`） | 替换 Next.js AI SDK Runtime 为本仓 `ExternalStoreRuntime`；`Thread` 必须从官方 `thread.aui.tsx` 派生，仅做最小受控补丁 |
| **基准 C：自有数据源 Runtime** | `assistant-ui/assistant-ui` (`239b840e6f2360eaec4ee46efd7c92ce5f146319`) `examples/with-external-store/app/MyRuntimeProvider.tsx` | 自有 NestJS 后端与 SSE 协议接入 `useExternalStoreRuntime` 的唯一装配参考 | 对应本仓 `StudioRuntimeAssembly.tsx`，由 `ChatRuntimeProvider`（正式 Chat）与 `usePlaygroundController`（Playground）共享 |
