# Shared packages

继承 [根规则](../AGENTS.md)，按任务读取 [契约](../docs/CONTRACTS.md)。
- 纯同构 ESM TS；禁止 Node/DOM/React/NestJS/DBOS/pg 和 apps 依赖；用 package exports 公共 API，避免跨包私有路径。
- DSL、变量、表达式、事件 reducer 与协议各自单一事实源，复用 Zod/FEEL/Ajv，类型与运行时 Schema 同源。
- 改契约先写正反例，兼容历史数据/版本；破坏性变化 ADR、迁移与兼容策略；跨包 build/typecheck。
