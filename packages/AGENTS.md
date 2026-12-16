# Shared packages 局部规则
继承 [根规则](../AGENTS.md)。必读 [核心契约](../docs/contracts/core-contracts.md) 和 [执行可靠性](../docs/contracts/execution-reliability.md)。
- 纯 ESM 同构 TS；禁止 Node、DOM、React、NestJS、DBOS/pg 及 apps 依赖。类型与运行时 Schema 同源；公开 API 用包 exports，避免跨包私有路径。
- DSL、变量、表达式、事件 reducer、协议契约各自单一事实源；使用 Zod、FEEL、Ajv 原生能力，避免两套解析器。破坏性契约变化记录 ADR、迁移与兼容策略。
- 修改契约先写正反例、跨包 build/typecheck；版本快照和历史事件必须可读取。
