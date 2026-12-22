---
name: documentation-maintenance
description: Maintain repository knowledge for agents when changing architecture, product contracts, implementation guidance, or cleaning stale documentation. Use for documentation audits and updates to AGENTS.md.
---
# 文档维护工作流

读取 [知识地图](../../../docs/README.md)。
1. 先定位当前权威文件及真实代码、Schema、manifest/lockfile、脚本和测试，不以旧文档作为事实证明。
2. 对旧规则区分：有效且唯一 → 提炼；重复 → 指向权威位置；过期 → 删除；历史决策 → ADR/Git/Issue；未知 → 明确待验证而非编造。
3. 按任务路由更新少量章节。AGENTS 只留跨任务红线、索引和命令；模块指令只留局部差异；专业工作流放 Skill。禁止整篇搬运或把过程日志当规范。
4. 检查所有引用、机器可读注册表、门禁及 PR；新增文档须有索引和明确更新条件，存量删除须迁移有效业务安全约束。
5. 运行 lint:governance、适用工程检查；在 PR 列出删除/替换/保留、证据及未验证事项。不得通过放松上游保护或测试规避失败。
