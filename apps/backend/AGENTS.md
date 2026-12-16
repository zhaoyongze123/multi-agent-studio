# Backend 局部规则
继承 [根规则](../../AGENTS.md)。必读 [后端架构](../../docs/architecture/backend-architecture.md)、[执行可靠性](../../docs/contracts/execution-reliability.md)、[安全](../../docs/standards/security-standards.md)。
- NestJS 模块化单体、Drizzle/Postgres、DBOS、FEEL、官方 A2A/Workbench SDK；Controller 薄、业务服务集中，禁止客户流程硬编码。
- DBOS tsc 确定性执行；操作幂等 key、Session 隔离、事务和事件一致性按契约；不承诺未验证的跨实例/远端 exactly-once。
- 数据变更正式迁移；真实 PG 集成、并发/恢复/权限负例；Workbench 能力未证实则不实现假接口，生产拒绝测试身份。
