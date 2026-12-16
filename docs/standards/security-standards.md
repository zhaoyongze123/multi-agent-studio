# 安全与生产就绪规范

安全优先于 UI 和功能完整度。当前缺少正式 Workbench 指定 Agent/长期授权及对象级 ACL，不允许对真实客户数据开放生产访问。开发/测试可在 loopback 隔离环境使用测试身份与确定性 Agent；staging/production 禁止测试身份、测试 Agent、自动清理/seed 客户流程，配置错误应 fail closed。生产就绪须另行验收，不从 CI 推导。

- 身份：官方 Workbench SDK 验签/委托；不得伪造平台协议、持久化短期用户断言、用 application token 冒充用户。后台授权未确认时暂停/拒绝。
- 权限：CASL/服务端领域策略覆盖 Workflow、版本、Run、Agent、Session、Artifact、HumanTask；每个读取/写入/事件订阅验证对象和租户；前端隐藏不是安全机制。输入输出 Zod/Ajv 校验。
- 数据：参数化 SQL、受限 FEEL、不可信 Agent 输出仅作数据；禁止任意 eval、任意环境变量、任意 URL/文件访问。外部地址 allowlist、超时、大小与格式检查，防 SSRF、XSS、路径遍历和资源耗尽。
- 秘密：只提交 .env.example，不提交真实令牌、数据库、日志、测试截图中客户数据；Pino/OTel 脱敏，不记录完整敏感输入输出。依赖审查与锁文件同步；重大依赖变更 ADR。
- 运行：真实健康检查区分 live/ready，生产 CORS/来源白名单、配置 schema、限流、取消与退出清理；单实例限制直到分布式锁与事件机制验证。PostgreSQL/DBOS 双库一致性备份与恢复演练、迁移前备份和可执行回滚方案。
- 验收：服务端拒绝越权、伪造身份、任意版本、危险表达式、恶意文件、重复审批；运行环境不启动测试服务。未有自动门禁的项目标记待建设，不声称已实施。
