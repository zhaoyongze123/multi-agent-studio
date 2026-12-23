# assistant-ui 上游来源、版本锁定与官方 Thread 基准

> 职责：记录前端 Chat 基座依赖的 assistant-ui npm 版本、registry 源码快照、Base/Radix 变体、文件哈希治理与官方 Thread 扩展插槽基准。资产清单与哈希以 [asset-registry.json](../../design-system/asset-registry.json) 为准。

## 锁定基线

| 项 | 锁定值 | 校验位置 |
|---|---|---|
| npm 包 | `@assistant-ui/react@0.15.45`、`@assistant-ui/react-markdown@0.14.29` | `apps/frontend/package.json` + `pnpm-lock.yaml`，由 `pnpm lint:governance` 校验 |
| 官方源码标签 | `@assistant-ui/react@0.15.45` | commit `239b840e6f2360eaec4ee46efd7c92ce5f146319` |
| 官方源码路径 | `packages/ui/src/components/react/assistant-ui/elements` | `https://github.com/assistant-ui/assistant-ui` |
| registry 快照 | `registry-2026-12`（抓取于 2026-12-22） | `https://r.assistant-ui.com/{thread,thread-list,attachment,file,image,markdown-text,reasoning,tool-fallback,tool-group,follow-up-suggestions,...}.json` |
| Registry style / 变体 | `assistant-ui/elements` / `radix` | 本地受保护文件统一采用 Radix 变体（`asChild` / `radix-ui`），不使用 Base UI `render` 变体 |
| 许可证 | MIT | 资产登记表 |
| 受保护目录 | `apps/frontend/src/components/ui/upstream/assistant-ui/*` | 21 个文件登记 `sha256`、`registryStyle`、`variant`、`sourceSnapshot` |

registry 快照的 JSON 声明依赖 `@assistant-ui/react@^0.15.45`，因此 npm 版本与 registry 快照统一锁定在 0.15.45，避免“锁 0.15.44 却运行 0.15.45 模板”的隐式漂移。

## 源码对齐审计

以 `@assistant-ui/react@0.15.45` 标签源码为基准，归一化本地 import 路径（registry 路径改写为 `@/components/ui/upstream/assistant-ui/*`）后比对：

| 本地受保护文件 | 行数 | 与 0.15.45 源码关系 |
|---|---|---|
| `elements/thread.aui.tsx` | 1108 | 一致（仅 import 路径改写） |
| `elements/thread-list.aui.tsx` | 556 | 一致 |
| `elements/tool-fallback.aui.tsx` | 1365 | 一致 |
| `elements/tool-group.aui.tsx` | 229 | 一致 |
| `elements/image.tsx` | 689 | 一致 |
| `elements/reasoning.aui.tsx` | 127 | 一致 |
| `elements/follow-up-suggestions.aui.tsx` | 83 | 一致 |
| `elements/attachment.shared.tsx` | 231 | 一致（仅 import 路径改写） |
| `elements/attachment-state.ts` | 59 | 一致（仅 import 路径改写） |
| `elements/markdown-text.tsx` | 338 | 一致（仅 import 路径改写） |
| `elements/file.tsx` | 426 | 一致 |
| `elements/media-player.tsx` | 379 | 一致 |
| `elements/surfaces.tsx` | 122 | 一致 |
| `elements/attachment.aui.tsx` | 71 | Radix 变体（`asChild` + `previewKeys`），0.15.45 包源码为 Base UI `render` 变体（54 行） |
| `elements/tooltip-icon-button.tsx` | 48 | Radix 变体（`asChild` + `Slot.Slottable` + `delayDuration={0}`），0.15.45 包源码为 `render` 变体（49 行） |
| `elements/collapsible-root.tsx` | 33 | Radix 变体（`radix-ui` Collapsible），0.15.45 包源码为 `@base-ui/react/collapsible`（19 行） |
| `elements/reasoning.tsx`、`hooks/*`、`utils/*` | — | registry 快照文件，随 `registry-2026-12` 登记 |

结论：`thread`、`thread-list`、`tool-fallback` 等模板此前记录的“与 0.15.44 标签不一致”来自 registry 快照已对齐 0.15.45；版本统一到 0.15.45 后仅剩 Radix / Base UI 变体差异，且变体差异已逐文件登记。

## 官方 Thread 基准与扩展插槽

- 原样基准：`apps/frontend/src/components/ui/upstream/AssistantUiThread.stories.tsx` 直接挂载受保护的官方 `Thread`，用 Storybook 本地 runtime（仅测试资产）提供消息，不经过业务包装。
- 基准故事：`OfficialThreadConversation`（默认欢迎页与消息渲染）、`OfficialThreadEmpty`（空会话）、`OfficialThreadExtensionSlots`（验证扩展插槽）。
- 验证命令：`pnpm --filter @studio/frontend build-storybook`，并在 Storybook 中人工核对三个故事。

### 官方扩展插槽（`thread.aui.tsx`）

| 接口 | 可用扩展点 | 说明 |
|---|---|---|
| `ThreadProps` | `components`、`autoFocus` | 仅此两个 props，无 className/自定义 Composer 入口 |
| `ThreadComponents` | `AssistantMessage`、`Welcome`、`Indicator`、`ToolFallback`、`ToolGroup`、`ReasoningGroup`、`TaskGroup`、`ComposerExtra` | `AssistantMessage` / `Welcome` 可整段替换；其余为消息分组、工具与输入区附加插槽 |
| 消息正文 | `MessagePrimitive.GroupedParts` + `MarkdownText` / `ToolFallback` / `ToolGroup` / `ReasoningGroup` / `TaskGroup` / data renderer | 业务消息应通过 Parts / data renderer 扩展，禁止在 `Text` 插槽整体替换官方消息 |
| 用户消息 | 无 `UserMessage` 替换插槽 | `thread.aui.tsx` 内部 `UserMessage` 固定渲染，`role === "user"` 直接走内部实现 |
| Composer | 仅 `ComposerExtra` 插槽 | 输入框、发送/取消、附件与引用预览由官方内部实现 |

### 迁移边界

- 因官方 `ThreadComponents` 不提供完整 `UserMessage` 与 `Composer` 替换插槽，`apps/frontend/src/applications/chat/upstream/StudioOfficialThread.tsx` 从受保护的 `thread.aui.tsx` 受控派生（保留官方结构、`isNewChatView`/`isHistoryLoadingView`、滚动与回复状态），仅通过显式 `PATCH[1..4]` 接入 `UserMessage` 插槽、`StudioThreadOptionsContext`（`allowAttachments` / `placeholder` / `disabled` / `testId`）、`StudioComposerQuotePreview` + Ghost Text `Tab`/`Escape`、以及 `ComposerAction` 透传；旧 `StudioThread.tsx` 已删除，不得吸收领域业务逻辑。
- 后续 PR3 收敛正式 Chat 与 Playground 的唯一 Runtime 装配；PR4 收敛消息 Parts 与领域投影；PR6 再淘汰被官方能力覆盖的重复实现。

## 升级与治理规则

1. 升级必须同时更新：`apps/frontend/package.json`、`pnpm-lock.yaml`、`asset-registry.json` 的 `versionLock` / `registrySnapshot` / `variant` 与受影响文件 `sha256`，并同步本文件对齐矩阵。
2. 禁止只重算哈希掩盖未审查的源码变化；禁止把 Base UI 变体与 Radix 变体混用在同一受保护目录。
3. 每次变更执行：`pnpm lint:governance`、`pnpm lint:design`、`pnpm --filter @studio/frontend build-storybook`、`pnpm check:all`、`pnpm test:integration`、`pnpm test:e2e`。
