# Isolated Agent test service

继承 [根规则](../../AGENTS.md)，读 [架构](../../docs/ARCHITECTURE.md)、[质量](../../docs/QUALITY.md)、[运行](../../docs/OPERATIONS.md) 对应章节。
- 仅隔离演示与自动化，官方 A2A SDK 与可选 OpenAI Agents SDK；隔离模型/工具循环，实际 Studio 业务副作用归 backend，禁止生产 app 直接 import。
- 合成数据、可复现幂等及失败、明确测试来源；无真实客户系统副作用，真实模型与确定性测试分开报告。
