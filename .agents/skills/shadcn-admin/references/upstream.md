# shadcn-admin 上游基准与工具链

## 上游仓库与版本锁定

| 项 | 锁定值 |
|---|---|
| 上游仓库 | `https://github.com/satnaing/shadcn-admin` |
| 发布标签 | `v2.2.1` |
| 精确 Commit SHA | `de00d9aecf83d50a2aba9770fdf25c4811b39281` |
| 许可证 | MIT |
| 目标基座范围 | 完整后台应用架构（布局、导航、路由、DataTable、Forms、Users、Settings、Dashboard） |

## 依赖版本对照（`apps/frontend/package.json` vs `shadcn-admin@de00d9a`）

| 技术项 | 当前 `apps/frontend` | `shadcn-admin` `v2.2.1` | 迁移注意事项 |
|---|---|---|---|
| Router | `react-router-dom@^7.6.0` | `@tanstack/react-router@^1.168.22` | 路由体系不同；需经 ADR 0012 验证是否独立 Admin App |
| React | `^19.1.0` | `^19.2.5` | 同属 React 19 主版本 |
| Vite | `^6.3.0` | `^8.1.6` | 独立 App 或升级构建工具时需验证插件兼容 |
| Zod | `^3.25.76` | `^4.3.6` | Zod v3 → v4 存在 API 差异，Adapter/Schema 需对齐 |
| TypeScript | `^5.9.3` | `~6.0.3` | 仅独立或升级时统一 |
| pnpm | `11.1.2` | `12.23.0` | 仓库根 `packageManager` 仍为 `pnpm@11.1.2` |
| Tailwind CSS | `^4.1.0` | `^4.2.2` | 同属 Tailwind v4 |
| TanStack Table | `^8.21.3` | `^8.21.3` | 版本一致，但当前 `DataTable` 含服务端分页扩展 |
| TanStack Query | `^5.76.0` | `^5.99.0` | 同属 v5 |
| React Hook Form | `^7.56.4` | `^7.72.1` | 同属 v7，搭配 `@hookform/resolvers` |

## 官方 `shadcn` CLI 与 MCP 获取入口

日常在 `apps/frontend` 下使用锁定版本的 CLI 获取最新组件与官方配置，不依赖人工凭记忆手写：

```bash
cd apps/frontend
pnpm dlx shadcn@4.24.1 info --json
pnpm dlx shadcn@4.24.1 search @shadcn --query sidebar
pnpm dlx shadcn@4.24.1 docs sidebar table dialog
```

- `apps/frontend/components.json` 已配置：`style: "new-york"`、`baseColor: "neutral"`、`iconLibrary: "lucide"`、`tailwind.css: "src/index.css"`、`cssVariables: true`。
- MCP（参考 `.agents/skills/shadcn/mcp.md`）仅作为检索 Registry 组件的可选增强，**不能替代** `satnaing/shadcn-admin` 完整应用源码获取，也不作为环境强依赖。
