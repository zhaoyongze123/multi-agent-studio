# 视觉回归与浏览器截图验收规范（Visual Gate）

> 自动化测试通过不代表视觉布局合格。关键页面与 App Shell 变更必须保留真实浏览器截图并完成布局溢出与暗黑模式核对。

## 1. 必测视口与主题矩阵

| 场景 | 视口尺寸 | 主题 | 检查重点 |
|---|---|---|---|
| **桌面端标准** | `1440 x 900` | Light | 侧栏与主区比例、卡片栅格对齐、无横向溢出、左下角账号菜单完整可见 |
| **窄屏桌面 / 平板** | `1024 x 768` | Dark | 侧栏折叠/响应式、对话与拓扑面板不挤压变形、深色语义 Token 对比度正常 |

## 2. 自动化布局断言要求

在 Playwright 视觉验收用例中，除功能断言外，必须包含以下结构化断言：
1. `document.documentElement.scrollWidth <= window.innerWidth`（无意外水平滚动条）；
2. 关键页面主区域（`header`、`main`、左下角 `user-account-menu-trigger`）`boundingBox()` 宽高 > 0 且位于视口内；
3. 捕获真实页面截图至 `tests/e2e/screenshots/`（运行产物不提交 Git，但在本地及 CI Artifact 中可检查），覆盖：
   - 用户端 `/apps`（应用广场）
   - 用户端 `/apps/app_outbound_calc/chat`（对话工作台 + 拓扑联动）
   - 管理端 `/applications` 与 `/users`
   - 左下角 `UserAccountMenu` 展开态与 403 越权拦截页
