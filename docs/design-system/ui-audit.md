# Official-first UI 治理与存量审计

职责：记录 Multi-Agent Studio 的官方 shadcn 工具链、组件来源、Registry 白名单、存量审计结论与整改证据。权威机器配置见 [registry-policy.json](registry-policy.json) 与 [ui-component-manifest.json](ui-component-manifest.json)。

## 强制工作流

所有 UI 任务按 [DESIGN](../DESIGN.md) 的 Official-first UI 开发工作流执行：加载 `.agents/skills/shadcn/SKILL.md` → `pnpm ui:info` → 已有实现检查 → Application → Block → Pattern → Component 检索 → `ui:search/view/docs` → `ui:diff`/dry-run → 官方 CLI 安装 → 业务 Adapter/Hook/Props/Composition 接入 → 真实浏览器视觉与交互验收 → `pnpm lint:ui`、`pnpm check:all`、`pnpm test:visual`、`pnpm test:e2e` → PR。

## 官方工具链

- 官方 Skill：`.agents/skills/shadcn`，锁定 `shadcn-ui/ui@b37b8de86abf8da35698ac8a0249118959330ed6`。
- 固定 CLI：`shadcn@4.24.1`（`apps/frontend/package.json`），统一脚本 `ui:info`、`ui:docs`、`ui:add`、`ui:search`、`ui:view`、`ui:diff`。
- 统一配置：`apps/frontend/components.json`（`new-york` / `radix` / `lucide` / Tailwind v4 / `src/index.css`）。
- Registry 白名单：`@shadcn`、`assistant-ui`、`ai-sdk`、`motion-primitives`；禁止重叠 UI 框架，新增 UI 依赖必须先登记 `allowedUiDependencies`。
- 组件完整性：`components/ui/*` 全部登记在 `ui-component-manifest.json` 并校验 SHA-256；`components/ui/upstream/*` 继续由 `asset-registry.json` 保护。

## 存量审计与整改结果

| 问题类别 | 审计发现 | 整改结果 |
|---|---|---|
| 重复/自研通用交互 | `components/ui/command-dialog.tsx` 手写命令面板，与官方 `CommandDialog` 重复 | 删除；新增业务组合 `components/composite/QuickSearchDialog.tsx` 复用官方 `CommandDialog`/`CommandGroup`/`CommandItem` |
| 上游组件漂移 | `Alert`、`AlertDialog`、`Avatar`、`Breadcrumb`、`Checkbox`、`Collapsible`、`Command`、`Dialog`、`Popover`、`ScrollArea`、`Sheet`、`Skeleton`、`Slider`、`Switch`、`Table`、`Tabs`、`Tooltip` 与官方 CLI 版本不一致 | 通过官方 CLI 4.24.1 同步为官方实现，登记为 `official-cli` 并保护 SHA-256 |
| 自研 ARIA 控件 | `ApplicationsTable`、`AgentsStatusFilter` 手写 `role="tablist/tab"` 筛选条 | 改为官方 `ToggleGroup` / `ToggleGroupItem` |
| 自研菜单语义 | `MessageActionBar` 移动端 Drawer 手写 `role="menu/menuitem"` | 改为官方 `Button` 列表；桌面 `DropdownMenu` 使用 `DropdownMenuGroup` |
| 上游 API 适配 | `sidebar-nav.tsx` 使用旧 `ScrollArea orientation` 自定义属性 | 适配官方 `ScrollArea` API，移除自定义属性 |
| 合法业务扩展 | `badge` 语义状态变体、`sidebar` 应用壳适配、`resizable` 分栏适配 | 保留并在 manifest 登记原因、允许偏差与退出条件；上限 5 项 |
| 存量空态债务 | `components/composite/EmptyState.tsx` 仍被 28 处业务调用 | 登记为 `legacyAuditDebt`，退出条件为迁移至官方 `Empty` 后删除；禁止新增通用 UI 例外 |

## 门禁与视觉基准

- `pnpm lint:ui`：检查官方 Skill/CLI 锁定、`components.json`、Registry 白名单、依赖治理、组件清单与 SHA-256、受保护上游登记、业务目录重复/自研通用 UI 检测。
- `pnpm test:visual`：Playwright 官方基准视觉回归，基线位于 `tests/e2e/official-ui-baseline.spec.ts-snapshots/`；CI 在 E2E 阶段以 `E2E_VISUAL=1` 执行。
- `pnpm check:all`：已包含 `pnpm lint:ui`。
- PR 模板强制要求填写复用层级、上游来源/Registry/锁定版本、官方 CLI 安装命令、业务扩展范围及官方基准/视觉回归证据。
