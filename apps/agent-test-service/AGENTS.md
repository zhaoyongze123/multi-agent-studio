# Test Agent 局部规则
继承 [根规则](../../AGENTS.md) 与 [测试规范](../../docs/standards/testing-standards.md)。仅用于隔离演示/自动化，使用官方 A2A SDK；无真实客户系统副作用。模拟数据变化、幂等及失败必须可复现，明确标记测试来源。生产 app 不直接 import；不得将测试行为或固定 Agent ID 写入通用 Runtime。测试通过不等于 Workbench 联调。
