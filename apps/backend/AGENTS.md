# Backend

继承 [根规则](../../AGENTS.md)。按任务读取 [架构](../../docs/ARCHITECTURE.md)、[契约](../../docs/CONTRACTS.md)、[质量安全](../../docs/QUALITY.md) 与 [数据治理](../../docs/DATA_GOVERNANCE.md)。

- NestJS 模块化单体，薄 Controller、Service/Runtime 业务边界；Drizzle/PostgreSQL、DBOS、FEEL/Zod/Ajv 与官方 A2A/Workbench adapter。DBOS tsc、确定性 step，Session 锁、逻辑幂等、运行版本与事件一致性，不承诺未验证 exactly-once。
- 正式迁移与开发 bootstrap 分开；对象/租户权限、输入、文件和外部 URL 在服务端验证。禁止虚构接口、客户 ID 硬编码、生产 Sandbox 回退。
- 真实数据驱动：读取接口不得自动写入演示模型/Skill/应用；演示种子集中在显式入口并经 `assertDemoDataAllowed()` 限制在非生产 Sandbox；本地开发身份仅非生产初始化。
- 按变更风险补真实 PG 集成、并发/恢复/权限与异常负例；测试通过不等于真实平台联调。
