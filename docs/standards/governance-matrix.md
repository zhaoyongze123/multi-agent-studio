# 治理覆盖矩阵

截至初始工程基线：规则与事实分开。Hard Gate 表示 CI 配置要求执行，不代表已通过；实际结果以对应 commit 的 Actions 为准。主分支保护及审批必须核验仓库设置，CODEOWNERS 文件不自动启用 required review。

| 领域 | 强制方式 | 当前覆盖 / 未覆盖 |
|---|---|---|
| TypeScript/构建/ESLint | Hard Gate | check:all；共享包先构建；类型声明不是运行时校验 |
| 模块边界 | Hard Gate + Review | lint:arch 已有模式检查；完整 import 图、DI、dead code 仍需 Dependency Cruiser/Knip 或等效成熟工具 |
| 设计 | Hard Gate + Review | lint:design 现有有限规则及登记豁免；shadcn、Storybook、视觉验收待完善 |
| 治理文档 | Hard Gate | lint:governance 检查必需文件/索引及相对链接；语义正确性需审查 |
| 数据/业务 | Hard Gate | 单元 + PG/DBOS/A2A 集成；迁移、并发、崩溃恢复覆盖待增加 |
| 浏览器 | Hard Gate（CI 配置） | 现有预置出库场景；从零编排、角色、错误路径仍需增加 |
| 安全 | Review / 待门禁 | 现有 redlines；CASL、secret scanner/Gitleaks、Semgrep、依赖审查与负例尚需落实，不能声称已通过 |
| 性能 | Review / 待门禁 | 需要数据集与预算；未测不能报告 FPS/延迟指标 |
| Git | CODEOWNERS + Review | Issue-first、PR、治理文件 owner；Ruleset/required checks 未由本变更配置 |
| 生产 | 人工/平台验收 | Workbench SDK、真实授权、容器及备份恢复仍未验证 |

任何例外必须逐文件/逐规则记录原因、风险、责任 Issue、退出条件；禁止全目录豁免或移除检查。规则调整必须单独说明，禁止在业务 PR 中悄悄修改门禁。新增治理工具先评估已有能力与成熟方案，不为“层数”增加依赖。
