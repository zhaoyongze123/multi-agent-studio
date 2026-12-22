# Frontend Architecture & Design System Consolidation Audit

> **Audit Scope**: Full inventory of all 193 files under `apps/frontend/src/` and frontend dependencies in `apps/frontend/package.json`.
> **Policy**: Upstream-first UI Engineering — zero unnecessary custom UI implementations; retain only genuine product-domain logic and thin adapters.

## 1. Executive Summary & Target Layered Architecture

| Layer | Responsibility | Authoritative Assets | Agent Modification Policy |
|---|---|---|---|
| **L5 · Product Layer** | Chat, Workflow Studio, Apps Portal, Admin, Sandbox | `src/pages/*`, `src/features/*` | Business features & composition |
| **L4 · Business Adapter Layer** | DTO / `ExecutionEvent` / `RunSnapshot` / `WorkflowDSL` → Upstream UI view models | `src/features/conversation/adapters/*`, `src/features/runtime/view-models.ts`, `src/features/studio/graph-commands.ts` | **Core custom engineering scope** |
| **L3 · Official Product Interaction Patterns** | Trace, Subagent, Tool, Message, Bubble, CodeBlock | `src/components/ui/upstream/*` (verbatim `shadcn/ui` `radix-nova` registry) | **Protected by SHA-256 checksum gate** (no ad-hoc rewrites) |
| **L2 · Base UI & Infrastructure** | Radix UI + shadcn/ui base controls, `@assistant-ui/react`, `streamdown`, `motion`, `@tanstack/react-query` / `react-table`, `@xyflow/react` + `elkjs`, CodeMirror 6 | `src/components/ui/*`, `src/lib/motion.ts` | Official primitives + theme tokens only (no injected motion gimmicks) |
| **L1 · Design Tokens & Official Tailwind Utilities** | OKLCH semantic tokens, official `shadcn/tailwind.css` (`@custom-variant data-open/data-closed`, `accordion-down/up`, `@utility shimmer`) | `src/index.css` | Centralized theme governance |

### Governance Notice: Workflow Canvas (`@xyflow/react` vs `FlowGram`)
- `AGENTS.md` §3, `docs/adr/0001-tech-stack.md`, `docs/design-system/capability-ownership.json`, and `scripts/check-arch-boundaries.mjs` (line 82) **explicitly mandate `@xyflow/react@13` + `elkjs` and prohibit `@flowgram.ai/`**.
- Per `AGENTS.md` §2 ("规则冲突必须修订权威文件和 ADR，不得静默绕过"), `WorkflowCanvas.tsx`, `WorkflowNodeCard.tsx`, `WorkflowEdge.tsx`, and `elk-layout.ts` are classified as **`Retain (Governed by ADR-0001)`** in this consolidation. Migrating to FlowGram requires a formal ADR superseding ADR-0001 and updating `scripts/check-arch-boundaries.mjs`.

---

## 2. Classification Legend

- **Replace**: Replace custom implementation with verbatim official upstream source (`shadcn/ui` `radix-nova` registry / official patterns).
- **Restore**: Remove non-upstream injections/wrappers from base UI primitives to restore clean shadcn/ui behavior.
- **Remove**: Delete dead, zero-usage, or superseded custom components/wrappers/styles.
- **Compose**: Compose official upstream primitives rather than maintaining bespoke card/border/collapsible shells.
- **Adapt**: Keep thin domain adapter mapping Multi-Agent Studio business data to official upstream UI components.
- **Retain**: Keep necessary product-domain logic (DSL, runtime projection, Workbench/Sandbox providers, permissions, replay, CodeMirror variable picker).

---

## 3. Full Component & Module Audit Ledger (All 193 Source Files)

### 3.1 Upstream Protected UI Assets (`src/components/ui/upstream/` — Added in Phase 3)

| Asset | Action | Upstream Source (`radix-nova`) | Protection |
|---|---|---|---|
| `components/ui/upstream/collapsible.tsx` | **Replace (New Verbatim)** | `https://ui.shadcn.com/r/styles/radix-nova/collapsible.json` | SHA-256 verified in `lint:governance` |
| `components/ui/upstream/trace.tsx` | **Replace (New Verbatim)** | `https://ui.shadcn.com/r/styles/radix-nova/trace.json` | SHA-256 verified in `lint:governance` |
| `components/ui/upstream/code-block.tsx` | **Replace (New Verbatim)** | `https://ui.shadcn.com/r/styles/radix-nova/code-block.json` | SHA-256 verified in `lint:governance` |
| `components/ui/upstream/message.tsx` | **Replace (New Verbatim)** | `https://ui.shadcn.com/r/styles/radix-nova/message.json` | SHA-256 verified in `lint:governance` |
| `components/ui/upstream/bubble.tsx` | **Replace (New Verbatim)** | `https://ui.shadcn.com/r/styles/radix-nova/bubble.json` | SHA-256 verified in `lint:governance` |
| `components/ui/upstream/SubagentTrace.stories.tsx` | **Compose (Storybook Baseline)** | `https://ui.shadcn.com/docs/ai-elements/radix/subagent.md` | Verbatim Official Demo + Running + Details + Adapter Demo |

### 3.2 Base UI Components (`src/components/ui/` — 22 production files + 1 story)

| File | Classification | Finding & Action |
|---|---|---|
| `components/ui/card.tsx` | **Restore** | Had `Spotlight` from `motion-primitives` injected into base `Card` with 0 production callers passing `spotlight`. Restored clean shadcn/ui `Card`. |
| `components/ui/badge.tsx` | **Restore** | Had `TextMorph` from `motion-primitives` injected into base `Badge` with 0 production callers passing `morph`. Restored clean shadcn/ui `Badge` (+ `outline`/`secondary` variants compatible with official AI Elements Subagent Details). |
| `components/ui/button.tsx` | **Restore** | Added official shadcn/ui `icon-xs` size variant required by verbatim `CodeBlockCopyButton`. |
| `components/ui/alert.tsx`, `checkbox.tsx`, `dialog.tsx`, `input.tsx`, `popover.tsx`, `resizable.tsx`, `select.tsx`, `separator.tsx`, `sheet.tsx`, `sidebar.tsx`, `skeleton.tsx`, `slider.tsx`, `table.tsx`, `tabs.tsx`, `textarea.tsx`, `tooltip.tsx` | **Retain / Align** | Existing Radix + shadcn/ui base primitives in active use across Studio & Admin; aligned with official tokens (no custom motion injections). |
| `components/ui/command-dialog.tsx`, `dropdown-menu.tsx`, `hover-card.tsx` | **Compose (Phase 5 backlog)** | Currently lightweight Radix Popover/Dialog wrappers; keep functional compatibility, schedule full shadcn Radix Menu/HoverCard swap in future base-UI refresh. |

### 3.3 AI Elements & Trace Components (`src/components/blocks/ai-elements/` & `src/components/blocks/trace/`)

| File | Classification | Finding & Action |
|---|---|---|
| `features/conversation/activity/RunActivityTimeline.tsx` | **Replace + Adapt** | Previously 1,017 lines with outer bordered card (`rounded-xl border bg-card/70`), hand-rolled `grid-rows` collapsibles, `BorderTrail`, `TextShimmer`, absolute dot rail, and `ToolCallInlineStrip`. Refactored to compose verbatim upstream `Trace` / `TraceCollapsible` / `TraceLine` / `TraceIcon` / `TraceTitle` / `TraceDescription` / `CodeBlock` via `adapters/agent-trace-adapter.ts`. |
| `features/conversation/adapters/agent-trace-adapter.ts` (+ `.test.ts`) | **Adapt (New)** | Pure, unit-tested business adapter mapping `RunActivity[]`, `TimelineRound[]`, `AgentRunActivity`, `ToolRunActivity`, `GroupRunActivity`, `HandoffRunActivity` to official shadcn Trace/Subagent view models. |
| `components/blocks/ai-elements/ToolCallCard.tsx` (+ `.stories.tsx`) | **Replace + Adapt** | Previously duplicated 3 collapsible engines (`ExpandableSection`, manual button toggle, `Disclosure` + `SlidingNumber`) and raw `<pre>` blocks. Refactored business inline tool rows & `ToolActivityGroup` onto verbatim upstream `Trace` + `TraceCollapsible` + `CodeBlock` (`size="sm"`). |
| `components/blocks/ai-elements/MarkdownContent.tsx` | **Retain (Upstream Streamdown)** | Thin wrapper around official `streamdown` + inline citation popover. |
| `components/blocks/ai-elements/MessagePartRenderer.tsx` | **Adapt** | Business message parts dispatcher (`text`, `tool_call`, `workflow_call`, `structured_result`, `business_entity`, `artifact`, `image`, `error`, `citation`). |
| `components/blocks/ai-elements/AttachmentChips.tsx`, `ClarificationPromptCard.tsx`, `ConnectionStatusBanner.tsx`, `KpiMetricStrip.tsx`, `MessageActionBar.tsx`, `ResourceReferenceChip.tsx`, `chat-utils.ts` (+ `.test.ts`) | **Adapt / Retain** | Thin domain adapters for attachments, human clarification forms, SSE reconnect banner, KPI metrics, message actions, citations, and formatting helpers. |
| `components/blocks/ai-elements/TaskProgressList.tsx` | **Compose** | Renders workflow DSL node progress queue; keep clean without unnecessary visual clutter. |
| `components/blocks/trace/ExecutionTraceTree.tsx` | **Compose** | Live/Replay side-panel trace tree driven by `selectTraceTreeVM`. |

### 3.4 Motion Primitives (`src/components/motion-primitives/` — 14 files + 1 story)

| File | Classification | Production Callers | Action |
|---|---|---|---|
| `morphing-popover.tsx` | **Remove** | 0 | Deleted dead primitive (never used in product code). |
| `progressive-blur.tsx` | **Remove** | 0 | Deleted dead primitive (never used in product code). |
| `spotlight.tsx` | **Remove** | 0 (after `Card` Restore) | Deleted unused mouse-tracking glow primitive. |
| `border-trail.tsx` | **Retain (Scoped)** | 1 (`WorkflowNodeCard` active node) | Removed from `RunActivityTimeline.tsx` (subagent steps now use clean upstream `TraceLine status="running"` shimmer). |
| `text-shimmer.tsx` | **Replace (Chat/Trace)** | Reduced to 1 (`ComposerDock` waiting state) | Replaced in `RunActivityTimeline` & `MessageRows` with official CSS `@utility shimmer` via `TraceLine status="running"`. |
| `disclosure.tsx` | **Replace (ToolCallCard)** | Reduced to 1 (`ExpandableSection`) | Removed from `ToolCallCard` (replaced by upstream Radix `TraceCollapsible`). |
| `animated-background.tsx`, `animated-group.tsx`, `morphing-dialog.tsx`, `scroll-progress.tsx`, `sliding-number.tsx`, `text-effect.tsx`, `text-morph.tsx`, `transition-panel.tsx` | **Retain (Audited MIT Upstream)** | Active in Studio/Dashboard/Tabs/Image zoom | Keep audited MIT motion-primitives where genuinely used; no new ad-hoc motion wrappers permitted. |

### 3.5 Custom Patterns (`src/components/patterns/` — 8 files)

| File | Classification | Finding & Action |
|---|---|---|
| `ProcessingStatusLine.tsx` | **Replace in Chat** | Replaced in `MessageRows.tsx` with official upstream `Trace` + `TraceLine status="running"` (eliminating stacked `TextMorph` + `TextShimmer` + `SlidingNumber` over-animation). Keep export for backward compatibility / Storybook pattern catalog. |
| `ExpandableSection.tsx` | **Replace in ToolCallCard** | Replaced in `ToolCallCard` by upstream `TraceCollapsible`. Keep thin export in `patterns/` for non-Trace disclosure use cases. |
| `AnimatedTabs.tsx`, `MasterDetailLayout.tsx`, `SettingsLayout.tsx`, `elapsed.ts`, `index.ts`, `patterns.test.ts` | **Retain** | Layout & elapsed helpers actively used by `TabbedSideWorkspace`, `InboxPage`, `SettingsPage`. |

### 3.6 Conversation Feature (`src/features/conversation/` — 19 files)

| Files | Classification | Action |
|---|---|---|
| `ConversationWorkspace.tsx`, `MessageRows.tsx`, `ComposerDock.tsx`, `QuoteBlocks.tsx`, `SelectionToolbar.tsx`, `SuggestedFollowups.tsx` | **Adapt** | Keep `@assistant-ui/react` ExternalStoreRuntime + SSE orchestration; replace custom `ProcessingStatusLine` in `MessageRows.tsx` with verbatim upstream `TraceLine`. |
| `AgentReportCard.tsx`, `activity/BusinessResultCard.tsx`, `TabbedSideWorkspace.tsx`, `workspace-panels.tsx` | **Adapt / Retain** | Core domain collaboration & side-workspace projection (with React Flow NaN/keep-alive fix retained). |
| `run-activity-projection.ts`, `business-presentation.ts`, `conversation-helpers.ts`, `copy-text.ts` (+ 4 `.test.ts` files) | **Retain** | Pure domain projection & business schema presentation logic (100% product IP). |

### 3.7 Data Table, Composite, Graph, Workflow, Editor, Layout, Sandbox, Studio, Pages, Hooks, Lib, Stores

| Group | Count | Classification | Rationale |
|---|---|---|---|
| `components/blocks/data-table/*` (5 files) + `components/composite/DataTable.tsx` | 6 | **Retain (Upstream TanStack + shadcn)** | Standard TanStack Table v8 + shadcn Table blocks. |
| `components/composite/*` (15 prod + 6 stories) | 21 | **Retain / Adapt** | Product domain composites (`AgentPicker`, `AvatarPicker`, `HumanTaskForm`, `DynamicSchemaForm`, `ResourceAvatar`, `StatusBadge`, `ConfirmDialog`, `FormDialog`, `FormDrawer`, `EmptyState`, `ErrorState`, `ForbiddenState`, `PageHeader`, `AttachmentItem`, `IconActionButton`). |
| `components/graph/*` (5 files) | 5 | **Retain (ADR-0001)** | `@xyflow/react@13` + `elkjs` workflow canvas, node card, edge, ELK layout. |
| `components/workflow/*` (16 prod + 2 stories) | 18 | **Retain** | DSL node config editors, variable schema editor, variable picker, artifact viewer, file preview (`pdfjs-dist`/`xlsx`), execution inspector. |
| `components/editor/*` (2 files) | 2 | **Retain** | CodeMirror 6 instruction & artifact editors. |
| `components/layout/*` (7 files) | 7 | **Retain** | Dual-portal shell (`AppShell`, `PortalShell`, `AppSidebar`, `Header`, `ContentLayout`, `WorkspaceLayout`, `UserAccountMenu`). |
| `features/sandbox/*` (7 files) | 7 | **Retain** | Sandbox agent/model/skill/connector/playground isolation & SSE stream. |
| `features/studio/*` (6 files) | 6 | **Retain** | DSL graph commands, node palette, edge inspector, studio toolbar & test console. |
| `features/dashboard/*` (1 file), `features/runtime/*` (2 files) | 3 | **Retain** | Dashboard overview & runtime trace/canvas view-model selectors. |
| `pages/*` (15 files) | 15 | **Retain** | Route-level product pages (`AppChatPage`, `AppsPortalPage`, `StudioPage`, `WorkflowsPage`, `ApplicationsPage`, `AgentsPage`, `ExecutionsPage`, `LiveExecutionPage`, `ReplayPage`, `InboxPage`, `DashboardPage`, `UsersPage`, `SettingsPage`, `WorkspacePage`). |
| `hooks/*`, `lib/*`, `stores/*`, `App.tsx`, `main.tsx` | 18 | **Retain** | SSE `useRunStream`, `useCurrentUser`, `useProviderCapabilities`, `useElapsedTimer`, API client, DSL utils, motion tokens, Zustand canvas focus store. |
| `src/index.css` | **Compose / Restore** | Added official `shadcn/tailwind.css` `@custom-variant data-open`/`data-closed`, `@keyframes accordion-down`/`accordion-up`, and `@utility shimmer` / `@utility shimmer-none` / `@keyframes tw-shimmer` required by verbatim upstream `trace.tsx`. |

---

## 4. Frontend Dependency Audit (`apps/frontend/package.json`)

| Dependency | Status | Reason |
|---|---|---|
| `radix-ui` | **Added** | Official unified Radix UI package required by verbatim `shadcn/ui` `radix-nova` upstream components (`collapsible.tsx`, `bubble.tsx`). |
| `@radix-ui/react-*` (9 packages) | **Retain** | Used by existing `components/ui/*` primitives; zero runtime conflict with `radix-ui`. |
| `@assistant-ui/react`, `streamdown`, `motion`, `lucide-react`, `sonner`, `class-variance-authority`, `clsx`, `tailwind-merge` | **Retain** | Core authorized UI/Chat/Markdown/Motion stack. |
| `@xyflow/react`, `elkjs`, `@codemirror/*`, `@tanstack/react-query`, `@tanstack/react-table`, `react-hook-form`, `react-resizable-panels`, `react-router-dom`, `react-use-measure`, `zustand`, `pdfjs-dist`, `xlsx` | **Retain** | Core authorized Studio/Data/Preview/State stack (all actively imported in `src/`). |

---

## 5. Phased Execution Summary

- **Phase 0–1**: Full 193-file audit & target layered architecture codified in this ledger.
- **Phase 2**: Installed `radix-ui`; added official `shadcn/tailwind.css` shimmer & accordion CSS utilities to `src/index.css`; restored clean `Card`, `Badge`, and `Button` (`icon-xs`).
- **Phase 3**: Installed verbatim `shadcn/ui` `radix-nova` upstream components (`collapsible.tsx`, `trace.tsx`, `code-block.tsx`, `message.tsx`, `bubble.tsx`) under `src/components/ui/upstream/` + verbatim Storybook reproduction (`SubagentTrace.stories.tsx`).
- **Phase 4**: Built unit-tested `agent-trace-adapter.ts` and refactored `RunActivityTimeline.tsx`, `ToolCallCard.tsx`, and `MessageRows.tsx` onto verbatim upstream `Trace` + `Subagent` + `CodeBlock`.
- **Phase 5–6**: Deleted dead zero-usage primitives (`morphing-popover.tsx`, `progressive-blur.tsx`, `spotlight.tsx`), removed non-upstream injections from `Card`/`Badge`, and cleaned redundant card borders & `BorderTrail` clutter from chat collaboration.
- **Phase 7**: Verified via `npm run check:all`, `npm run build:storybook`, unit tests, and 3-way Playwright Chromium visual parity screenshots (Official Demo vs Local Storybook Verbatim vs Live Multi-Agent Studio Light/Dark).
- **Phase 8**: Codified permanent **Upstream-first UI Engineering Policy** in `AGENTS.md`, `apps/frontend/AGENTS.md`, `docs/design-system/reuse-policy.md`, `docs/design-system/asset-registry.json` (with `protectedUpstreamFiles` SHA-256 checksums), `docs/design-system/capability-ownership.json`, and automated SHA-256 verification inside `scripts/check-governance.mjs`.
