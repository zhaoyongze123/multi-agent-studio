# 前端标准开发流程（SOP）

本文件是前端实施顺序的唯一权威，适用于新页面、组件、交互、缺陷修复、重构和跨端任务。全仓复用策略见 [DEVELOPMENT](DEVELOPMENT.md)，架构约束见 [ARCHITECTURE](ARCHITECTURE.md)，视觉契约见 [DESIGN](DESIGN.md)，测试标准见 [QUALITY](QUALITY.md)。不得因任务小或由 Agent 实施而跳过适用步骤。

## 工具链与硬边界

- 直接加载仓库锁定的 [官方 shadcn Skill](../.agents/skills/shadcn/SKILL.md) 及相关规则、[CLI 参考](../.agents/skills/shadcn/cli.md)、[Registry 参考](../.agents/skills/shadcn/registry.md)。其来源、CLI 版本及范围见 [SOURCE](../.agents/skills/shadcn/SOURCE.md) 与 [skills-lock](../.agents/skills-lock.json)。已在仓库内，无须每次安装；不得复制/改写为自研替代 Skill。
- UI 任务统一通过 `apps/frontend/components.json` 和官方 CLI。仓库当前 CLI 锁定为 `shadcn@4.24.1`，官方 Skill 中的 latest 示例在本仓代换为锁定版本；升级须独立 PR，同时核验官方 Skill、CLI、配置和资产。
- 优先官方 `@shadcn` Registry。第三方 Registry 只允许已登记的上游及明确批准的来源/精确 item；新增来源须先审查许可、依赖、执行风险、版本与兼容性，更新 [资产登记](design-system/asset-registry.json)，需要 namespace 时修改 components.json；不得随意安装陌生 URL 或执行其附带脚本。
- 能力归属以 [capability-ownership](design-system/capability-ownership.json) 为准：管理端复用 shadcn-admin 社区完整应用，Chat/Playground 独占 assistant-ui（禁止 shadcn chat rules 替代其 Runtime），图编辑归 React Flow/ELK；不要求不支持 Registry 的完整应用强行用 CLI 获取，按对应上游锁定源码流程执行。
- 禁止手写、改写或在业务目录复制已有的通用 UI、表格、表单交互、浮层、导航和动效；禁止截图复刻、额外无意义 wrapper、重复 Runtime、绕过受保护源码目录。只允许领域数据/事件/权限 Adapter、基于官方 props/slots 的组合、专有业务交互和统一主题 token；通用能力无成熟方案时按 DEVELOPMENT 自研例外申请，获得明确维护者批准后才实施。

## 阶段与退出条件

| 阶段 | 输入 | Agent 必须执行 | 输出 / 退出条件 |
|---|---|---|---|
| 0 上下文 | 需求、Issue、目标目录 | 读根和局部 AGENTS、SOP、设计、架构、能力归属和适用 Skill；UI 任务运行 CLI info | 目标、真实产品入口、技术基线、Skill 与 CLI 上下文明确 |
| 1 存量及上游检索 | 产品目标、项目上下文 | 查仓库已有能力/消费者，按 DEVELOPMENT L5 应用→L4 子系统→L3 页面/Block/Pattern→L2 组件→L1 API 评估；CLI search/view/docs 查 Registry 与实际 API | 复用表记录候选、版本、许可、源码入口、失败限制与选定最高可行层级 |
| 2 方案 | 复用结论 | 对照 DESIGN Page Design Contract、真实 API、权限、状态与移动端；定义 Adapter、扩展插槽、旧实现淘汰；例外先获批准 | 可执行的改动清单、业务边界和验收用例；未批准不得写自研通用 UI |
| 3 获取与保护 | 选定上游及版本 | 已安装则直接复用；新增/更新 shadcn 资产执行 dry-run、diff、add；完整应用走其锁定源码；检查所有依赖和 CSS 变化，登记来源及文件哈希 | 无意外覆盖、依赖锁与资产记录一致；有可复现官方示例基准 |
| 4 业务接入 | 官方实现、业务契约 | 使用 props、slots、领域 Hook/Adapter、数据映射和语义 token；真实 API 及权限；删除被替代重复代码 | 真实调用链、单测、无第二数据源、Loading/Empty/Error/403 正反例 |
| 5 验收 | 可运行页面或组件 | 新增/升级上游 UI 先运行官方示例（Storybook 或独立锁定基准），再检查实际业务；按 DESIGN 与 QUALITY 做真实浏览器、键盘、深浅主题和 1440×900 / 768×1024 / 390×844 验收 | 可复现测试结果/截图、基准差异和未通过项；非视觉改动说明不适用原因 |
| 6 交付 | 验收结果、diff | 运行静态门禁及按风险测试；填 PR 模板的复用审查、前端流程证据、自研例外与实际验收；独立 Review | CI 结论与证据齐备；缺少实际验收、批准或测试不得宣称完成 |

## CLI 操作顺序

在仓库根目录出发，执行以下**示例**；实际组件名称按任务替换，锁定版本以 SOURCE 为准。命令输出保留在 PR 或关联 CI 日志，不提交缓存/临时产物。

```bash
cd apps/frontend
pnpm dlx shadcn@4.24.1 info --json
pnpm dlx shadcn@4.24.1 search @shadcn -q "dialog"
pnpm dlx shadcn@4.24.1 view @shadcn/dialog
pnpm dlx shadcn@4.24.1 docs dialog

# 仅确实需要引入或更新资源时
pnpm dlx shadcn@4.24.1 add dialog --dry-run
pnpm dlx shadcn@4.24.1 add dialog --diff
pnpm dlx shadcn@4.24.1 add dialog
```

- 先读 info 的 framework、base、style、iconLibrary、aliases、resolvedPaths 和已安装组件；失败先修复环境/配置，不凭记忆补写组件。已存在的同一组件不重新安装；检查其调用方式与 API。
- diff 默认展示有限文件；逐个检查所有受影响文件，必要时用 `add ITEM --diff PATH` / `--view PATH`。不默认使用 `--overwrite`、`--all`、`init --force` 或 preset apply。更新必须明确批准范围并审查生成 diff。
- CLI 输出的官方 Registry 文件仅接受 CLI 必需的 alias/依赖解析结果，不二次手改。新增或修改 `src/components/ui/` 中生产 TS/TSX/JS/JSX 文件（测试、stories 除外）须在现有 `protectedUpstreamFiles` 登记实际路径、assetId、upstreamUrl、license、sha256；基础控件（非 upstream 子目录）另记录 `registryItem`、`installCommand`、`sourceSnapshot`（精确版本/Registry 快照标识及证据）。已存在未登记基线不冒充官方原样；首次触碰须先通过 CLI 核验并收敛，再登记。删除已保护文件时同步移除登记并说明替代调用链。
- 从官方 Skill 读取适用规则而不是重写规则；若锁定 CLI 与实时 Registry 不兼容、无网络或无真实验收环境，停止有关改动并报告阻塞，不以手写替代。
- 官方依据：[CLI](https://ui.shadcn.com/docs/cli)、[Skills](https://ui.shadcn.com/docs/skills)、[Registry](https://ui.shadcn.com/docs/registry)。

## PR 与自动化

根/局部 AGENTS 负责强制路由；[PR 模板](../.github/PULL_REQUEST_TEMPLATE.md) 负责记录本次证据，已有 `pnpm lint:design`、`pnpm lint:governance` 和 PR 门禁负责可自动检查项。实际触及 apps/frontend 的 PR 必须填写「前端流程证据」五项；UI 源码/配置改动需记录实际锁定 CLI info 命令，基础组件新增/修改需有 Registry 安装和资产记录。纯前端文档/测试或非 UI 变更也如实填写相应 N/A 理由；安装无需重复时说明复用路径。

静态检查只能验证证据格式、路径、登记和哈希，不能证明 Agent 真执行 CLI、源码一定来自上游或语义上没有重复实现。Reviewer 必须实际审阅 diff、CLI 输出、官方基准、真实调用链与产品行为；不得把填表或全绿 CI 当作独立验收。
