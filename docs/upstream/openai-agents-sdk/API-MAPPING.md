# SDK 与平台 API 映射及生产化边界

> 职责：定义 OpenAI Agents SDK（L3）与 `multi-agent-studio` 平台适配层（L2）/ 业务层（L1）之间的能力映射，并明确 PoC 临时实现与生产级要求的边界。

## 1. 能力归属与映射矩阵

| 能力 | L3（OpenAI Agents SDK） | L2（平台薄适配层） | L1（业务平台与持久化） |
|---|---|---|---|
| Agent 定义 | `Agent` / `SandboxAgent` | `AgentFactory` 将配置转为 SDK 对象 | PostgreSQL `AgentDefinition` 与版本管理 |
| 模型推理与工具循环 | `Runner.run()` | 仅传参、超限与取消控制 | 无（禁止业务层自研循环） |
| Model Provider | `OpenAIChatCompletionsModel` | URL 安全校验、非思考模式策略 | 模型配置中心与密钥加密存储 |
| Tools / MCP | `tool()`、SDK MCP Client | 业务工具授权过滤与幂等包装 | Connector 注册、凭证与审批流 |
| Skills | `skills()`、`localDirLazySkillSource()` | 按 Agent 授权装配 Skill 目录 | Skill 上传、版本与权限管理 |
| Session | `Session` 接口与 `Runner` 读写 | `PostgresSdkSessionStore` 实现 | `SessionManagerService` 作用域与并发锁 |
| Sandbox 生命周期 | `DockerSandboxClient` / `UnixLocalSandboxClient` | 注入只读输入、导出输出与超时清理 | 运行配额、安全镜像与审计日志 |
| Streaming | `raw_model_stream_event` / `run_item_stream_event` | `EventAdapter` 映射领域事件 | `EventStore`（单调 `seq`）+ SSE 推送 |
| 产物原件传递 | `session.readFile()` + `Manifest` 注入 | `ArtifactStore` 鉴权加载原件 | `File` / `Artifact` 服务、SHA-256 与血缘 |
| 确定性多 Agent 编排 | `asTool()`（仅用于自主协作） | Workflow Node 调度 Native Provider | DBOS + Workflow DSL + 反向唤醒 |
| 外部 Agent 互操作 | 无 | `WorkbenchAdapter` / `A2AAdapter` | 外部 Provider 配置与网关 |

## 2. PoC 非生产等价边界清单（生产化前必须补齐）

1. **`MemorySession` ≠ 数据库持久化会话**：生产必须基于 SDK `Session` 接口实现 PostgreSQL 持久化存储与 `SessionManagerService` 并发锁。
2. **`LocalArtifactStore` ≠ 生产级产物存储服务**：PoC 仅验证本地 blob + JSON 索引；生产需接入受控文件/对象存储、PostgreSQL 元数据表与完整清理策略。
3. **Docker `networkMode: 'none'` ≠ 完整安全隔离体系**：生产容器必须补齐 CPU/内存/PIDs/磁盘限额、非 root 运行用户、禁止挂载 Docker Socket、禁止暴露平台 API Key 到容器环境变量。
4. **Snapshot `resume()` 成功 ≠ 任意工具调用可断点重试**：有外部副作用的工具必须结合幂等键与 DBOS 检查点对账，禁止无条件重试。
5. **单次 ACL 拒绝测试 ≠ 完整多租户权限体系**：生产产物访问必须接入现有 CASL/RBAC 与项目级授权校验。
6. **PoC 内置 `.xlsx` / `.pdf` Python 脚本 ≠ 自研文档处理框架**：`excel-artifact-tools` 仅作为无外网容器内的测试夹具，不得演进为平台自研办公文档解析库。
