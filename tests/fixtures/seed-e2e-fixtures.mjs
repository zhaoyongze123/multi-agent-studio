/**
 * 自动化测试专用 Fixture 初始化（E2E / 集成测试）。
 *
 * 所有数据均通过正式管理 API 写入，仅用于隔离测试环境，不进入生产业务链路；
 * 与系统内置资产（System Assets）和用户资产（User Assets）保持独立命名与说明。
 */
import path from 'node:path';
import { ALL_PRESET_APP_SEEDS } from './workflow-presets/enterprise-presets.mjs';

const ADMIN_HEADERS = {
  'Content-Type': 'application/json',
  'x-dev-role': 'admin',
};

const TEST_MODEL_ID = 'model_test_deepseek_chat';
const TEST_SKILLS = [
  {
    id: 'skill_test_outbound_calc',
    name: '测试 Fixture：出库核算规则',
    version: 'v1',
    description: '自动化测试专用 Skill，定义出库差异率核算与维护核验口径',
    content:
      '# 出库核算规则（测试 Fixture）\n\n- 差异率 = Σ|出库数量 - 开票数量| / Σ出库数量\n- 差异率 <= 2% 视为通过，否则需要同步修正后重新核验\n',
  },
  {
    id: 'skill_test_risk_compliance',
    name: '测试 Fixture：风控合规检查',
    version: 'v1',
    description: '自动化测试专用 Skill，定义出库风控核验与审批发起规则',
    content:
      '# 风控合规检查（测试 Fixture）\n\n- 高差异率批次必须先同步修正台账\n- 核验通过后按幂等键提交审批单\n',
  },
];

function createClient(baseUrl) {
  return async function api(method, pathname, body) {
    const res = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers: ADMIN_HEADERS,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const error = new Error(
        `${method} ${pathname} 失败 HTTP ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`,
      );
      error.status = res.status;
      throw error;
    }
    return data;
  };
}

const TEST_PROVIDER_ID = 'prov_test_deepseek';

async function ensureTestModel(api) {
  const { models = [] } = await api('GET', '/api/models?includeDisabled=true');
  if (models.some((m) => m.id === TEST_MODEL_ID)) return false;
  const { providers = [] } = await api('GET', '/api/models/providers');
  if (!providers.some((p) => p.id === TEST_PROVIDER_ID)) {
    await api('POST', '/api/models/providers', {
      id: TEST_PROVIDER_ID,
      name: 'DeepSeek（Test Fixture）',
      protocol: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      logo: '/logos/providers/deepseek.svg',
      apiKeyEnvRef: 'DEEPSEEK_API_KEY',
      enabled: true,
      assetKind: 'user',
    });
  }
  await api('POST', '/api/models', {
    id: TEST_MODEL_ID,
    providerId: TEST_PROVIDER_ID,
    modelId: 'deepseek-chat',
    name: 'DeepSeek Chat（Test Fixture）',
    brand: 'deepseek',
    contextWindow: 65536,
    capabilities: {
      vision: false,
      tools: true,
      reasoning: false,
      structuredOutput: true,
    },
    defaultParams: { temperature: 0.2 },
    enabled: true,
    isDefault: true,
    assetKind: 'user',
  });
  return true;
}

async function ensureTestSkills(api) {
  const { skills = [] } = await api('GET', '/api/sandbox/skills');
  const existing = new Set(skills.map((s) => s.id));
  const created = [];
  for (const skill of TEST_SKILLS) {
    if (existing.has(skill.id)) continue;
    await api('POST', '/api/sandbox/skills', { ...skill, assetKind: 'user' });
    created.push(skill.id);
  }
  return created;
}

async function ensureTestConnector(api, { rootDir, testServiceUrl }) {
  const { connectors = [] } = await api('GET', '/api/sandbox/connectors');
  const payload = {
    name: '出库业务系统（Test Fixture MCP）',
    description: '自动化测试专用隔离业务系统 Connector，基于真实 MCP stdio 服务，不进入生产业务链路',
    transport: 'stdio',
    command: process.execPath,
    args: [path.join(rootDir, 'tests/fixtures/mock-outbound-mcp-server.mjs')],
    env: { AGENT_TEST_SERVICE_URL: testServiceUrl },
  };
  if (connectors.some((c) => c.id === 'conn_outbound_business')) {
    // 测试服务端口可能因集成/E2E 场景不同，始终同步到当前测试服务地址
    await api('PUT', '/api/sandbox/connectors/conn_outbound_business', payload);
    return false;
  }
  await api('POST', '/api/sandbox/connectors', { id: 'conn_outbound_business', ...payload });
  return true;
}

async function ensureWorkflow(api, dsl) {
  const workflowId = dsl.workflowId;
  let existing = null;
  try {
    existing = await api('GET', `/api/workflows/${encodeURIComponent(workflowId)}`);
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  const publishedDsl = existing?.workflow?.publishedDsl ?? null;
  const needsUpdate = !existing || JSON.stringify(publishedDsl) !== JSON.stringify(dsl);
  if (!existing) {
    await api('POST', '/api/workflows', { dsl });
  } else if (needsUpdate) {
    await api('PUT', `/api/workflows/${encodeURIComponent(workflowId)}`, { dsl });
  }

  let versionId = existing?.workflow?.publishedVersionId ?? null;
  if (!existing || needsUpdate || existing.workflow.status !== 'published' || !versionId) {
    const published = await api('POST', `/api/workflows/${encodeURIComponent(workflowId)}/publish`);
    versionId = published.versionId;
  }
  return { workflowId, versionId, created: !existing };
}

async function ensureApplication(api, preset, workflowId, versionId) {
  let existing = null;
  try {
    existing = await api('GET', `/api/applications/${encodeURIComponent(preset.appId)}`);
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  if (!existing) {
    await api('POST', '/api/applications', {
      id: preset.appId,
      name: preset.name,
      description: preset.description,
      icon: preset.icon,
      workflowId,
      publishedVersionId: versionId,
      status: 'published',
      summary: '',
      category: '通用助手',
      tags: ['test-fixture'],
      boundWorkflowIds: [workflowId],
    });
    return true;
  }

  if (existing.publishedVersionId !== versionId || existing.status !== 'published') {
    await api('PATCH', `/api/applications/${encodeURIComponent(preset.appId)}`, {
      workflowId,
      publishedVersionId: versionId,
      status: 'published',
    });
    await api('POST', `/api/applications/${encodeURIComponent(preset.appId)}/publish`, {});
  }
  return false;
}

export async function seedE2eFixtures(baseUrl, options = {}) {
  const rootDir = options.rootDir ?? path.resolve(import.meta.dirname, '../..');
  const testServiceUrl =
    options.testServiceUrl ??
    process.env.A2A_TEST_SERVICE_URL ??
    `http://127.0.0.1:${process.env.A2A_TEST_SERVICE_PORT || 4100}`;
  const skipBusinessPresets = Boolean(options.skipBusinessPresets);
  const api = createClient(baseUrl);

  const modelCreated = await ensureTestModel(api);
  const skillsCreated = await ensureTestSkills(api);
  const connectorCreated = await ensureTestConnector(api, { rootDir, testServiceUrl });

  const seededApps = [];
  const seededWorkflows = [];
  // 默认仅加载 E2E 实际依赖的出库预设：它只引用 3 个隔离业务 Agent，无需真实模型密钥即可在 CI 运行
  const appIds = options.appIds ?? ['app_outbound_calc'];
  if (!skipBusinessPresets) {
    for (const preset of ALL_PRESET_APP_SEEDS.filter((item) => appIds.includes(item.appId))) {
      const { workflowId, versionId, created } = await ensureWorkflow(api, preset.workflow);
      await ensureApplication(api, preset, workflowId, versionId);
      seededWorkflows.push(workflowId);
      seededApps.push(preset.appId);
      if (created) {
        // 保持顺序输出，便于测试断言初始化结果
      }
    }
  }

  return {
    testAssets: {
      modelCreated,
      skillsCreated,
      connectorCreated,
    },
    workflows: seededWorkflows,
    apps: seededApps,
  };
}
