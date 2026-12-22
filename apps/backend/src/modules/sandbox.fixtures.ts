import {
  SANDBOX_DEFAULT_MODEL_NAME,
  type SandboxConnectorDto,
  type SandboxModelConfigDto,
  type SandboxSkillDto,
} from '@studio/agent-protocol';

/**
 * Sandbox 隔离测试资产（独立管理、显式按需加载）：
 * - 仅在 AGENT_PROVIDER=sandbox 且非生产环境通过 POST /api/sandbox/demo-seed 写入 PostgreSQL；
 * - 读取接口不会自动写入，空库时页面展示 Empty State；
 * - 不得被 Workbench 生产业务链路引用。
 */
export const BUILTIN_SANDBOX_CONNECTORS: SandboxConnectorDto[] = [
  {
    id: 'conn_outbound_business',
    name: '出库与审批业务系统（隔离模拟）',
    type: 'builtin-mock',
    status: 'connected',
    description:
      '封装现有隔离模拟业务台账与幂等审批系统，按 Run/Session 隔离数据，不访问真实客户生产库。',
    authMode: 'internal-isolated',
    tools: [
      {
        name: 'query_outbound_batch',
        connectorId: 'conn_outbound_business',
        title: '查询出库批次台账',
        description: '读取当前执行上下文中指定批次的实发、开票与单价明细。',
        sideEffectLevel: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号，例如 BATCH-2026-001' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'calculate_discrepancy',
        connectorId: 'conn_outbound_business',
        title: '核算批次差异率',
        description: '汇总实发总量、开票总量与金额，计算差异率并按 2% 规则判定是否通过。',
        sideEffectLevel: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'check_outbound_policy',
        connectorId: 'conn_outbound_business',
        title: '合规风控规则核验',
        description: '按企业风控规则核验批次差异率与异常 SKU 明细，输出风险等级与核验意见。',
        sideEffectLevel: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'sync_outbound_batch',
        connectorId: 'conn_outbound_business',
        title: '同步修正异常台账',
        description: '发现超标差异后触发模拟台账同步维护并生成新数据版本。',
        sideEffectLevel: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '待同步维护的出库批次号' },
          },
          required: ['batchId'],
        },
      },
      {
        name: 'submit_approval_order',
        connectorId: 'conn_outbound_business',
        title: '幂等提交审批单',
        description: '基于核验通过的批次结果按幂等键发起正式审批单。',
        sideEffectLevel: 'approval',
        inputSchema: {
          type: 'object',
          properties: {
            batchId: { type: 'string', description: '出库批次号' },
            summary: { type: 'string', description: '审批摘要说明' },
          },
          required: ['batchId', 'summary'],
        },
      },
      {
        name: 'generate_report',
        connectorId: 'conn_outbound_business',
        title: '生成 Markdown 核验报告',
        description: '将本次分析或复核结论生成标准 Markdown 交付产物。',
        sideEffectLevel: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: '报告正文内容' },
          },
          required: ['summary'],
        },
      },
    ],
  },
  {
    id: 'conn_mcp_reserved',
    name: '外部 MCP Server 连接器（预留扩展）',
    type: 'mcp-reserved',
    status: 'reserved',
    description:
      '已按 MCP 工具 Schema 契约对齐，后续有真实外部 MCP Server 时可直接接入官方 MCP SDK，当前无模拟假实现。',
    authMode: 'mcp-stdio-or-sse',
    tools: [],
  },
];

export function buildSandboxDemoModels(
  env: NodeJS.ProcessEnv = process.env,
  now = new Date().toISOString(),
): SandboxModelConfigDto[] {
  const defaultBaseUrl = (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').trim();
  const defaultModelName = (env.DEEPSEEK_MODEL || SANDBOX_DEFAULT_MODEL_NAME).trim();
  return [
    {
      id: 'model_deepseek_flash',
      name: 'DeepSeek Flash（默认测试模型）',
      provider: 'deepseek',
      baseUrl: defaultBaseUrl,
      model: defaultModelName || SANDBOX_DEFAULT_MODEL_NAME,
      apiKeyEnvRef: 'DEEPSEEK_API_KEY',
      temperature: 0.3,
      maxTokens: null,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'model_deepseek_chat',
      name: 'DeepSeek Chat（通用对话）',
      provider: 'deepseek',
      baseUrl: defaultBaseUrl,
      model: 'deepseek-chat',
      apiKeyEnvRef: 'DEEPSEEK_API_KEY',
      temperature: 0.2,
      maxTokens: null,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function buildSandboxDemoSkills(now = new Date().toISOString()): SandboxSkillDto[] {
  return [
    {
      id: 'skill_outbound_calc',
      name: '出库核算业务规范',
      version: 'v1',
      description: '定义出库实发/开票差异率口径与异常 SKU 披露要求',
      content: [
        '1. **差异率口径**：`差异率 = |实发总数量 - 开票总数量| / 实发总数量 × 100%`。',
        '2. **通过阈值**：差异率 `<= 2%` 且不存在异常明细行时，方可判定通过。',
        '3. **数据真实性**：严禁编造任何批次号、数量或金额，必须先调用已授权工具拉取真实台账数据。',
        '4. **异常披露**：发现异常 SKU 时必须列明 SKU 编码、实发数、开票数与差额。',
      ].join('\n'),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'skill_risk_compliance',
      name: '企业风控合规核验规范',
      version: 'v1',
      description: '独立核验批次合规性与审批摘要格式规范',
      content: [
        '1. 必须核验差异率、异常 SKU 与原始台账一致。',
        '2. 若存在超标差异，必须明确驳回并说明原因，不得放行审批。',
      ].join('\n'),
      createdAt: now,
      updatedAt: now,
    },
  ];
}
