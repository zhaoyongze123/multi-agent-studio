# Native 能力资产与数据治理规范

本文件规定 **Native Capability & Application Bootstrap** 下的资产分类、加载方式、执行真实性与环境边界；命令入口见 [OPERATIONS](OPERATIONS.md)，质量门禁见 [QUALITY](QUALITY.md)。核心目标：平台内置能力必须是真实可执行的产品资产，而不是靠演示数据或模拟实现营造的功能假象。

## 资产分类

平台资产严格分为三类，命名、存储、生命周期与测试链路互不混用：

| 资产类型 | 定义 | 归属标识 | 存储/入口 | 管理原则 |
| --- | --- | --- | --- | --- |
| System Assets（系统内置资产） | 官方提供、真实可用的模型配置、Skills、MCP Connector、Agents、Workflows 与 Applications | `assetKind: "system"`；Connector `source: "system"` | 源码资产位于 `assets/native/`；通过 `pnpm bootstrap:native` 调用正式管理 API 幂等安装/发布 | 可按需安装；在管理端只读，禁止删除；必须基于真实模型、真实 MCP 工具与真实产物执行 |
| User Assets（用户资产） | 用户或管理员通过管理端/API 创建的 Agent、Skill、Connector、模型配置、工作流、应用及业务数据 | `assetKind: "user"`；Connector `source: "user"` | 管理端 / 正式管理 API / PostgreSQL 持久化 | 与系统资产隔离命名；可增删改；不得覆盖系统资产，不得被系统安装脚本改写 |
| Test Fixtures（测试 Fixture） | 仅用于自动化测试、E2E 与 Storybook 的隔离数据与模拟业务系统 | 独立命名空间 `test-fixture` / `conn_outbound_business` / `e2e-*` | `tests/fixtures/`、`tests/unit/`、`*.test.ts`、`*.stories.tsx` | 不进入生产业务链路；不随服务启动或读取接口自动加载；测试结束可清理 |

**真实内置应用不等于演示应用。** 判断标准不是是否预置，而是是否具备真实业务执行能力：真实模型调用、真实 Skill 规范加载、真实 MCP Server 工具发现与授权执行、真实文件/网络输入、真实可下载产物（Markdown / Word / PNG 等）。

## 强制规则

1. **禁止模拟 Connector 与模拟工具执行**：Connector 类型统一为 `mcp`，必须由真实 MCP Server（stdio 或 streamable-http）提供工具发现与调用；生产代码禁止出现 `builtin-mock`、静态模拟 Connector 列表或硬编码工具结果。
2. **禁止硬编码业务执行结果与伪造协作**：Agent 输出必须来自真实模型推理与真实工具返回；禁止通过脚本/模板/模拟事件伪造 Agent 协作过程、工具轨迹或产物文件。
3. **禁止读取/启动时自动写入业务资产**：服务启动与列表/详情接口不得自动创建模型、Skill、Agent、Connector 或应用；空库页面展示 Empty State。System Assets 只允许通过显式命令 `pnpm bootstrap:native` 安装。
4. **三类资产隔离**：
   - System Assets 只能由 `assets/native/` 与 `scripts/bootstrap-native-assets.mjs` 管理；更新时不得改变既有资产的 `system` 归属，不得覆盖同名 User Asset。
   - User Assets 由用户创建，系统安装脚本不得修改；删除系统资产必须被服务端拒绝。
   - Test Fixtures 只能存在于 `tests/`、测试文件或 Storybook stories 中；生产源码不得 import 测试 Fixtures 或演示预设。
5. **真实工具权限与授权**：Agent 的 `connectorIds` 与 `allowedToolNames` 必须显式声明；运行时通过 MCP toolFilter 与调用前二次 allowlist 校验执行授权，并记录真实工具调用轨迹。
6. **密钥不落库明文**：模型 API Key 由服务端使用加密主密钥（`STUDIO_SECRET_KEY`）以 AES-256-GCM 加密存储于 `model_providers.api_key_encrypted`，仅在服务端解密使用；禁止明文回传前端、写入日志或暴露给 Agent。可选的 `apiKeyEnvRef` 仅保存白名单内的服务端环境变量名（如 `DEEPSEEK_API_KEY`），用于系统资产引导或服务端密钥注入，不作为模型供应商配置来源；模型供应商 Base URL、协议、模型目录均由数据库注册表驱动。Connector 环境变量支持 `${ENV_VAR}` 引用。
7. **文件与网络安全边界**：Agent 工作区按 run/node 隔离，只允许访问当前工作区；`fetch_url` / `search_web` 执行 SSRF 防护（禁止本机、私网与凭据 URL），重定向逐跳校验；HTTP 请求优先使用系统 `curl` 以适配代理环境，并通过已校验 IP 固定目标。
8. **真实产物交付**：Workflow 产物必须来自 Agent 工作区真实文件（`NativeArtifactService` 落库 blob），下载接口返回完整原始字节；主 Agent 在工作区 `outputs/` 生成的交付文件由会话服务登记为助手消息附件并支持下载；禁止返回截断预览或占位文本冒充产物。
9. **生产环境边界**：`NODE_ENV=production` 时禁止 Sandbox 模式、本地开发身份与本地自动清理；测试 Fixture 初始化脚本仅用于隔离测试环境。
10. **统一 Agent 配置与执行链路**：同一个 Agent 无论作为应用对话主 Agent、工作流节点 Agent 还是 Playground 调试对象，都必须由 `NativeAgentRuntimeService` 从同一份注册表配置加载系统提示词、Skills、MCP Connectors、工具授权与工作区，并经同一执行器完成 MCP 建连、能力装配与 Runner 执行；各入口只提供运行上下文差异（应用附加指令、结构化输出约束、会话历史、工作区输入/产物）。对话入口的模型始终以用户当前选择的模型为准，Agent 绑定的 `modelConfigId` 仅用于工作流节点、Playground 与未显式传入对话模型的场景。禁止在单个入口内另起一套能力装配或工具过滤逻辑。

## 当前清单

### System Assets（`assets/native/`）

- **Models（1）**：`model_deepseek_chat`（DeepSeek Chat，供应商 `prov_deepseek` / protocol `deepseek` / Base URL `https://api.deepseek.com`，`apiKeyEnvRef: DEEPSEEK_API_KEY`；通过统一 `/api/models/providers` + `/api/models` 注册表安装，系统资产只读不可删）
- 历史 `sandbox_models` 表仅作为前向迁移来源保留，启动时幂等迁移到 `model_providers`/`model_definitions`；业务读写统一走统一模型注册表。
- **Skills（6）**：`skill_task_coordination`、`skill_excel_data_analysis`、`skill_pdf_document_processing`、`skill_word_report_generation`、`skill_data_visualization`、`skill_web_research`（每个均含真实 `SKILL.md` 操作规范）
- **MCP Connectors（3，内置注册表真实连接）**：
  - `conn_filesystem`：官方 `@modelcontextprotocol/server-filesystem`（stdio，工作区隔离）
  - `conn_office_tools`：自建真实 Office/数据 MCP Server（`parse_document`、`analyze_spreadsheet`、`create_report_document`、`create_chart`）
  - `conn_web_research`：自建真实 Web 检索 MCP Server（`search_web`、`fetch_url`）
- **Agents（4）**：`agent_chief_coordinator`（主 Agent / 任务协调）、`agent_data_analyst`（数据分析）、`agent_research_analyst`（研究）、`agent_document_writer`（文档生成）
- **Workflows（3）**：`wf_enterprise_data_analysis`、`wf_deep_research`、`wf_smart_document_processing`
- **Applications（3）**：`app_enterprise_data_analyst`（企业数据分析助手）、`app_deep_research_assistant`（深度研究助手）、`app_smart_document_assistant`（智能文档处理助手）

### Test Fixtures（`tests/fixtures/`）

- 工作流预设：`tests/fixtures/workflow-presets/`（原生产包 presets 已迁出，仅供单测 / 集成 / E2E）
- E2E 初始化器：`tests/fixtures/seed-e2e-fixtures.mjs`（通过正式管理 API 创建测试模型 `model_test_deepseek_chat`、测试 Skill、测试 Connector `conn_outbound_business`，默认仅加载 E2E 实际依赖的出库预设 `app_outbound_calc`，其余预设保留在 fixtures 供单测/Storybook 使用）
- 测试 MCP Server：`tests/fixtures/mock-outbound-mcp-server.mjs`（标准 MCP stdio 协议，转发到隔离 `agent-test-service` 的 `/mock-systems`，仅测试使用）
- 单元测试：`tests/unit/` 与各包内 `*.test.ts`；Storybook 展示仅引用 `tests/fixtures` 中的测试预设

## 门禁与验证

- `pnpm lint:data`：校验本规范章节、System Assets 清单、真实 MCP 接线、禁止模拟实现与演示入口、测试 Fixtures 隔离与前端禁则。
- `pnpm bootstrap:native`：显式安装/更新/发布 System Assets（幂等，可重复执行）。
- `pnpm verify:native`：真实端到端验收——真实 DeepSeek 模型 + 真实 MCP 工具 + 真实 Excel/DOCX 输入与公开网页检索，验证节点输出、工具调用轨迹与可下载产物（Markdown / Word / PNG）。
- `pnpm check:all`、`pnpm test:integration`、Playwright E2E：覆盖共享包、后端、前端、治理门禁与测试 Fixture 链路。
- 清理：`pnpm env:clean` 仅清理本地数据；清空后通过 `pnpm bootstrap:native` 重新安装系统内置资产。
