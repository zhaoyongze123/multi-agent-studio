# 治理覆盖矩阵

> 本矩阵区分自动化门禁与人工审查。Hard Gate 表示 CI 配置要求执行，不代表当前提交已经通过；实际结果以对应 commit 的 Actions 为准。CODEOWNERS 文件本身不会自动启用 required review，主分支保护和审批规则必须在 GitHub 仓库设置中核验。

| 领域 | 强制方式 | 当前覆盖 / 未覆盖 |
|---|---|---|
| TypeScript / 构建 / ESLint | Hard Gate | `check:all`；共享包先构建；类型声明不是运行时校验 |
| 模块边界 | Hard Gate + Review | `lint:arch` 有限模式检查；完整 import 图、DI、dead code 仍需 Dependency Cruiser/Knip 或等效成熟工具评估 |
| 设计 | Hard Gate + Review | `lint:design` 有限规则及登记豁免；视觉品质仍需 Storybook、真实浏览器和人工目视验收 |
| 治理文档与复用声明 | Hard Gate | `lint:governance` 检查必需文件、相对链接、能力归属 JSON 结构、必需能力项及 PR 复用审查模板；**不等于静态证明业务代码没有重复造轮子** |
| PR 复用审查证据 | Hard Gate（pull_request） | 独立 `PR reuse evidence` job 检查 PR 正文是否填写复用审查表、自研例外结论及验收证据；不对源码语义作自动判定 |
| 开源复用与架构一致性 | 独立 Code Review | 必须核对实际 diff 是否调用指定上游能力、是否删除重复实现、是否存在第二事实来源；不能由开发 Agent 自我声明替代 |
| 数据 / 业务 | Hard Gate | 单元 + PostgreSQL/DBOS/A2A 集成；迁移、并发、崩溃恢复覆盖按风险继续补充 |
| 浏览器 | Hard Gate（CI 配置）+ Visual Review | 现有预置场景；从零编排、角色、错误路径及视觉质量仍需真实浏览器验收 |
| 安全 | Review / 待门禁 | 现有 redlines；CASL、secret scanner/Gitleaks、Semgrep、依赖审查与负例尚需落实，不能声称已通过 |
| 性能 | Review / 待门禁 | 需要真实数据集与预算；未测不能报告 FPS/延迟指标 |
| Git | CODEOWNERS + Review | Issue-first、PR、治理文件 owner；Ruleset/required checks 未由本变更配置 |
| 生产 | 人工 / 平台验收 | Workbench SDK、真实授权、容器及备份恢复仍未验证 |

## 复用治理的边界

1. `AGENTS.md` 与局部规则向开发 Agent 下达强制约束。
2. `capability-ownership.json` 声明前端通用能力的唯一 owner 和允许的领域适配范围。
3. PR 模板要求提供仓库内实现、上游 API/版本、复用方式、自研例外和旧实现淘汰证据。
4. `lint:governance` 验证以上治理资产的结构完整性，并已纳入 `pnpm check:all`。
5. `PR reuse evidence` CI job 阻止缺少复用审查和验收证据的 PR 继续通过；它检查的是声明完整性，不是代码语义正确性。
6. 独立 Code Review 必须检查真实 diff。静态脚本无法可靠判断任意业务代码是否在语义上重复实现了某个开源能力，因此不得将治理脚本通过描述为“已证明没有造轮子”。
7. GitHub Ruleset / Branch protection 必须另行设置 required status checks 和 required reviewers；仓库文件不能代替平台设置。

任何例外必须逐项记录原因、证据、风险、责任 Issue、退出条件；禁止全目录豁免或移除检查。规则调整必须单独说明，禁止在业务 PR 中悄悄修改门禁。新增治理工具先评估已有能力与成熟方案，不为“层数”增加依赖。
