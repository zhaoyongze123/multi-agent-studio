# 领域契约导航

运行时类型、Schema、验证器与数据库 schema 是精确数据事实，避免复制大段接口。下列专题仅保存不可从类型推导的规则与安全边界。

| 任务 | 阅读 | 代码入口 |
|---|---|---|
| DSL、变量、Agent 协议、消息、引用、产物 | [Core](contracts/core-contracts.md) | [packages](../packages) |
| 运行身份、幂等、Session、DBOS、人审、恢复 | [Execution reliability](contracts/execution-reliability.md) | [runtime](../apps/backend/src/runtime) |
| 外部 Workbench 接口与限制 | [Platform gaps](contracts/workbench-platform-gaps.md) | [adapters](../apps/backend/src/adapters) |

改契约先更新共享包、兼容旧数据/版本、增加正反例，再改消费端；不得只改 UI 或另建一套业务 Schema。权限、生命周期见 [PRODUCT](PRODUCT.md)；测试见 [QUALITY](QUALITY.md)。Workbench 提议接口不等于真实接口。
