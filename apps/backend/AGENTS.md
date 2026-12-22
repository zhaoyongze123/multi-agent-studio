# Backend

继承 [根规则](../../AGENTS.md)。按任务读取 [架构](../../docs/ARCHITECTURE.md)、[契约](../../docs/CONTRACTS.md) 与 [质量安全](../../docs/QUALITY.md)。

- NestJS 模块化单体，薄 Controller、Service/Runtime 业务边界；Drizzle/PostgreSQL、DBOS、FEEL/Zod/Ajv 与官方 A2A/Workbench adapter。DBOS tsc、确定性 step，Session 锁、逻辑幂等、运行版本与事件一致性，不承诺未验证 exactly-once。
- 正式迁移与开发 bootstrap 分开；对象/租户权限、输入、文件和外部 URL 在服务端验证。禁止虚构接口、客户 ID 硬编码、生产 Sandbox 回退。
- 按变更风险补真实 PG 集成、并发/恢复/权限与异常负例；测试通过不等于真实平台联调。
