---
name: product-acceptance
description: Verify real product equivalence, multi-viewport responsiveness (desktop/tablet/mobile), theme consistency, keyboard navigation, and streaming stability in a real browser using Playwright.
---
# 产品与多端验收规范

验收前先读 [质量规范](../../../docs/QUALITY.md) 与 [设计规范](../../../docs/DESIGN.md)。

## 验收门禁

1. **核心功能等价**：会话（预热创建与单空会话复用/切换/重命名/删除/刷新恢复）、消息（发送/流式/停止/失败恢复）、草稿恢复、多 Agent 协作（串行/并行/Supervisor）、按 Run 打开拓扑、人审（挂起/审批/拒绝/恢复）、产物预览/下载、反向唤醒、重试幂等、断线重连。
2. **多视口响应式矩阵**：
   - 桌面 `1440×900`、平板 `768×1024`、手机 `390×844`（必要时加 `320px`/`375px`）。
   - **零页面级横向溢出**（`document.documentElement.scrollWidth <= clientWidth`）。
   - 移动端侧边栏抽屉化、拓扑/产物工作区全屏查看、虚拟键盘不遮挡输入与发送按钮。
3. **交互与视觉质量**：流式输出不引起异常滚动或布局跳动；浅色/深色主题对比度正常；支持键盘导航与 `prefers-reduced-motion`。
4. **禁止凑绿灯**：严禁通过删除失败 E2E 用例或放宽断言来掩盖产品回归。Storybook 验组件，Playwright 验完整产品，二者不可互替。
