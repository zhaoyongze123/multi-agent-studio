---
name: upstream-integration
description: Integrate upstream open-source templates, registry components, or skills with pinned versions, license checks, SHA-256 source protection, and zero-invasion extension slots. Use when importing or updating upstream source code.
---
# 上游源码集成与扩展流程

操作前先核对 [资产登记表](../../../docs/design-system/asset-registry.json) 与 [开发规范](../../../docs/DEVELOPMENT.md)。

## 执行步骤

1. **锁定版本与来源**：记录精确仓库 URL、commit SHA / npm 版本号、许可证（MIT/Apache-2.0 等）及依赖兼容情况。
2. **建立官方基准**：优先运行或对照官方完整示例（如 `assistant-ui` 的 `templates/default`、`examples/with-react-router`），确认真实 API 与样式表现。
3. **零侵入保护**：
   - 放入 `apps/frontend/src/components/ui/upstream/` 的文件受 `scripts/check-governance.mjs` 的 SHA-256 校验保护。
   - **禁止**直接修改受保护的上游源码或伪造哈希；必须通过官方扩展插槽、Adapter、外层业务容器或语义化 CSS Token 扩展。
4. **登记资产**：新增或升级上游文件时，同步更新 `docs/design-system/asset-registry.json`（含 `sha256`、`upstreamUrl`、`license`、`tailwindIntegration`）。
5. **门禁验证**：修改后必须通过 `pnpm lint:governance` 与 `pnpm lint:design`。
