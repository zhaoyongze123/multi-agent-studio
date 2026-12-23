# Official shadcn/ui Skill Source

- **Upstream Repository**: `https://github.com/shadcn-ui/ui`
- **Pinned Commit SHA**: `b37b8de86abf8da35698ac8a0249118959330ed6`
- **Source Path**: `skills/shadcn`
- **Fetched Date**: 2026-12-23
- **License**: MIT ([LICENSE.md](./LICENSE.md))
- **Pinned CLI Companion**: `shadcn@4.24.1` (verified against `apps/frontend/components.json`: `new-york` / `radix` / `lucide` / Tailwind v4)

## Scope & Conflict Boundary

- **Allowed scope**: Base UI primitives (`components/ui/*`), `shadcn` CLI & registry lookup, Tailwind v4 theme variables, forms/composition/icons/styling rules for Admin and non-Chat surfaces.
- **Explicitly excluded scope**: `rules/chat.md` (`MessageScroller`, `Message`, `Bubble`, etc.) MUST NOT override Chat Runtime, Thread, Composer, or Message rendering in `apps/frontend/src/applications/chat/` or `features/sandbox/playground/`. Chat & Playground Runtime remain exclusively owned by `assistant-ui` (`@assistant-ui/react@0.15.45`).
- **Protection**: All 22 upstream files in `.agents/skills/shadcn/` and `LICENSE.md` are kept verbatim and SHA-256 protected in `.agents/skills-lock.json`. Update only via an independent PR with diff & compatibility verification.
