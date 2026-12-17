# 主题与视觉预设规范（Theme Spec）

- **唯一视觉源**：`apps/frontend/src/index.css`（Tailwind CSS v4 `@theme inline` + CSS 语义变量）。
- **官方预设基线**：`shadcn/ui` `new-york` 风格 + `Neutral` 基色调色板（light / dark 完整 `oklch` 变量）+ `--radius: 0.625rem`。
- **基础库与图标**：Radix UI + Lucide React，统一由 `apps/frontend/components.json` 管理。
- **字体栈**：`Geist` 优先，搭配 `-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif` 中文系统字体回退。
- **业务语义扩展**：在保留 `shadcn/ui` Neutral 主体变量的基础上，保留 Multi-Agent Studio 所需的运行状态与连线语义 Token（`--success`、`--warning`、`--info`、`--running`、`--edge-*`、`--motion-*`）及 `prefers-reduced-motion` 降级规则。
- **禁止事项**：页面和复合组件只消费语义类名或 `var(--...)` Token，禁止硬编码十六进制色值或定义第二套主题文件。
