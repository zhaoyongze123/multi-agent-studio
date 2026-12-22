---
name: application-first
description: Evaluate and adopt complete open-source applications, templates, or subsystems before building custom pages or assembling low-level components. Use at the start of any new feature, subsystem replacement, or UI architecture refactor.
---
# Application-first 复用决策流程

开始任何新功能或架构重构前，先读 [架构](../../../docs/ARCHITECTURE.md) 与 [开发规范](../../../docs/DEVELOPMENT.md)。

## 核心原则

1. **按最高可行层级评估**：完整应用（L5）→ 子系统/完整模板（L4）→ 页面/模块（L3）→ 组件（L2）→ SDK/API（L1）。禁止用零散 L1/L2 组件拼装替代已有的 L4/L5 官方应用架构。
2. **反转依赖方向**：让成熟开源应用架构（如 `assistant-ui` 官方应用、`shadcn-admin`）作为宿主，业务能力通过薄 Adapter 和官方扩展插槽挂载，而不是自研巨型页面包裹开源组件。
3. **Single Ownership（单一归属）**：每项通用能力只能有唯一 owner（参考 [能力归属表](../../../docs/design-system/capability-ownership.json)）。严禁并存两套 Chat Runtime、两套服务端缓存或两套画布引擎。
4. **验证可运行基准**：先原样跑通官方模板/示例并锁定版本，再接入业务协议；不凭截图或想象重写。
5. **后端缺口不伪造**：官方模板支持但后端尚未提供接口的能力（如消息分支、原位编辑），直接隐藏对应 UI，不用前端假状态模拟。
