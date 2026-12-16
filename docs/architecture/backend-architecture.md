# 后端职责与依赖治理

采用 NestJS 模块化单体 + PostgreSQL + DBOS，不按六层机械建立目录或空壳接口。以下为目标职责，现有 Controller/Runtime 尚需逐步整理。

| 层 | 责任 | 技术 |
|---|---|---|
| B6 领域 | Workflow/Run/Session/HumanTask/Artifact 的业务规则与不变量 | TS 领域函数/服务 |
| B5 应用 | 用例、资源鉴权、事务边界、DTO、HTTP transport | NestJS Controller/Service、CASL、Zod |
| B4 执行 | 通用 DSL 解释、调度、重试、暂停恢复 | DBOS、FEEL |
| B3 契约 | DSL、变量、事件、Agent invocation、输出 | packages/*、Zod、Ajv |
| B2 适配 | 数据访问、外部 Agent、文件、事件发布 | Drizzle、A2A SDK、Workbench SDK |
| B1 基础设施 | 连接池、生命周期、日志、配置 | Node 24、Postgres、Pino、OTel |

这些编号是治理视图而非单向线性依赖图：Controller→应用用例→领域/执行端口；Runtime→共享契约及明确 adapter/service；具体 adapter 实现由 NestJS DI/启动桥接组装。领域规则不依赖 HTTP、React、DBOS 或具体 SDK；packages/* 保持纯同构，不引用 apps。禁止 app 间直接 import；测试服务经协议访问。Controller 不直接串接多项业务写入；共同业务由同一服务实现。避免为单一查询建立空转 repository/mapper 多层封装。

数据约束：Drizzle schema 为业务结构事实源，生成并提交可复核迁移；bootstrap 仅用于明确隔离的本地初始化，生产不使用手写 CREATE TABLE 代替 migration。DBOS System DB 独立管理，不手改其内部表。发布版本及指针同一事务、版本并发分配用唯一约束/行锁或 CAS；事务短小，外部 Agent I/O 不持有长事务；业务写入和事件需原子一致或明确可恢复的 outbox/重试契约。

权限：在服务端校验身份、租户、对象权限、工作流与版本归属、运行输入、Agent 可用范围；DB 查询带授权范围。日志关联 run/execution/attempt，脱敏；不泄漏内部异常。具体执行规则见 [execution-reliability](../contracts/execution-reliability.md)。现有 API 尚无完整 ACL，不能部署真实客户生产环境。
