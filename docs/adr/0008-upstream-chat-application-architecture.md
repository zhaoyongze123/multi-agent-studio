# ADR 0008: Adopt Upstream Chat Application Architecture

## Status
Accepted (2026-12-22)

## Context
Multi-Agent Studio already integrates `@assistant-ui/react` (`useExternalStoreRuntime`) alongside `shadcn/ui`, AI Elements, Streamdown, and Motion Primitives. However, the chat presentation and state-orchestration layer (`ConversationWorkspace.tsx`, `ComposerDock.tsx`, `MessageRows.tsx`, `PortalShell.tsx`) still maintained custom message projections, SSE lifecycle logic inside UI components, and hand-assembled thread chrome.

## Decision
1. **Application-first reuse via `assistant-ui` official templates**:
   - Generic chat UI (Thread layout, Composer, UserMessage, ThreadList, generic Attachments) adopts official `@assistant-ui/thread` and `@assistant-ui/thread-list` registry templates stored under `apps/frontend/src/components/ui/upstream/assistant-ui/`.
   - Do not reimplement generic chat scrolling, message rows, or composer layout when an upstream `assistant-ui` template or slot exists.
2. **Adapter boundary for enterprise domain data**:
   - Business messages, tool calls, workflow calls, artifacts, citations, quotes, and SSE streams map into `assistant-ui` runtime structures through dedicated adapters (`features/conversation/adapters/message-adapter.ts`, `thread-list-adapter.ts`, `attachment-adapter.ts`) and runtime hooks (`features/conversation/runtime/use-conversation-stream.ts`).
3. **Extension slots for Multi-Agent Studio capabilities**:
   - Domain-specific UI (Application Welcome, StudioAssistantMessage, ModelSelector + reasoning/vision controls, RunActivityTimeline / Trace, HumanTaskForm, on-demand Topology/Artifact side workspace) plugs into `assistant-ui` extension slots rather than rewriting the shell.
4. **Clear library boundaries**:
   - `assistant-ui`: Complete chat application shell, thread, composer, and thread-list interactions.
   - `shadcn/ui` + AI Elements: Base primitives, `ModelSelector`, Agent trace/tool visualization.
   - `Motion Primitives`: Targeted local transitions only (never owning chat layout architecture).
   - `Streamdown`: Unified streaming Markdown rendering.
5. **Upstream Governance**:
   - All verbatim upstream files in `apps/frontend/src/components/ui/upstream/` must be registered in `docs/design-system/asset-registry.json` (`assets` and `protectedUpstreamFiles`) with source URL, license, and SHA-256 checksum enforced by `pnpm lint:governance`.

## Amendment (2026-12-22): Minimal Controlled `StudioThread` Adapter & Full-Site Unification
- **Retain `StudioThread` as the minimal controlled chat adapter layer** (`apps/frontend/src/applications/chat/StudioThread.tsx`): Both `ChatApplication` and `SandboxPlaygroundPage` mount `StudioThread` instead of maintaining separate `ThreadPrimitive`/`ComposerPrimitive` implementations. `StudioThread` supplies only the three accepted UX capabilities absent from upstream `thread.aui.tsx` (`UserMessage` slot, Ghost Text `Tab`/`Esc` + localized placeholder, and quote draft preview / mobile 16px input), without absorbing domain business logic.
- **Retain official `thread.aui.tsx` as the protected upstream baseline**: `apps/frontend/src/components/ui/upstream/assistant-ui/elements/thread.aui.tsx` remains verbatim and SHA-256 protected as the upstream reference baseline, and is not forced to be mounted directly where doing so would regress accepted UX contracts.

## Amendment (2026-12-23): Single Shared Runtime Assembly Entry
- **One shared assembly entry**: `apps/frontend/src/applications/chat/runtime/StudioRuntimeAssembly.tsx` is the only production place that calls `useExternalStoreRuntime` and mounts `AssistantRuntimeProvider`. Both formal Chat (`ChatRuntimeProvider`) and Sandbox Playground (`SandboxPlaygroundPage`) use this entry, while each keeps its own domain adapter, backend API/SSE, and isolated message data; they do not share a writable conversation state.
- **One Thread/Composer shell**: both scenarios mount `StudioThread`; `scripts/check-arch-boundaries.mjs` rejects additional `ThreadPrimitive.Root` / `ComposerPrimitive.Root` implementations outside it.
- **Message parts convergence (PR4)**: formal Chat and Playground both project `Message DTO → assistant-ui Parts` through `features/conversation/message-parts-projection.ts` (workflow/tool dedup, fallback summary dedup, content → artifacts → citations order, citation aggregation, structured-result headline dedup) and render via `MessagePrimitive.Parts` with shared `MessagePartBlocks`; the legacy `MessagePartRenderer` duplicate renderer has been removed. Domain rendering (Workflow / BusinessResult / Artifact / Clarification / Followups) remains in message data parts.
- **Legacy cleanup and gates (PR6)**: removed verified dead duplicates (`AttachmentChips.tsx`, `hover-card.tsx`, `ProcessingStatusLine.tsx`, `patterns/elapsed.ts`). `useClickOutside.ts` is retained because protected upstream `motion-primitives` depend on it; `components/ui/command.tsx` is retained because protected upstream `model-selector.tsx` depends on it (its stray `cn` package import was corrected to `@/lib/utils`, and the unused `cn` dependency was removed; `command-dialog.tsx` remains the separate PortalShell global palette built on Dialog + real data). `scripts/check-arch-boundaries.mjs` now rejects a returning `MessagePartRenderer`, hand-written pointer split drag, missing `ResizablePanelGroup`, and Popover-simulated `DropdownMenu`; `MessageActionBar` desktop overflow uses the official Radix DropdownMenu while mobile keeps the official Vaul Drawer.
