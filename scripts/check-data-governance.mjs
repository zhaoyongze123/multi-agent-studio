#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const errors = [];
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

function walkFiles(relDir, extensions) {
  const start = path.join(ROOT, relDir);
  if (!fs.existsSync(start)) return [];
  const out = [];
  for (const entry of fs.readdirSync(start, { withFileTypes: true })) {
    const full = path.join(start, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      out.push(...walkFiles(path.relative(ROOT, full), extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push(path.relative(ROOT, full).split(path.sep).join('/'));
    }
  }
  return out;
}

function requireIncludes(file, terms, hint) {
  if (!exists(file)) {
    errors.push(`缺少文件: ${file}`);
    return;
  }
  const content = read(file);
  for (const term of terms) {
    if (!content.includes(term)) {
      errors.push(`${file} 缺少${hint}: ${term}`);
    }
  }
}

// 1. 治理文档与规范入口
for (const file of [
  'docs/DATA_GOVERNANCE.md',
  'docs/README.md',
  'docs/DEVELOPMENT.md',
  'docs/QUALITY.md',
  'docs/OPERATIONS.md',
  'AGENTS.md',
]) {
  if (!exists(file)) errors.push(`缺少数据治理文档或规范: ${file}`);
}
requireIncludes(
  'docs/DATA_GOVERNANCE.md',
  ['## 资产分类', '## 强制规则', '## 当前清单', '## 门禁与验证', 'System Assets', 'User Assets', 'Test Fixtures'],
  '资产治理章节',
);
requireIncludes('docs/README.md', ['DATA_GOVERNANCE.md'], '知识地图索引');
requireIncludes('AGENTS.md', ['docs/DATA_GOVERNANCE.md', 'bootstrap:native'], '根规则索引');
requireIncludes('docs/DEVELOPMENT.md', ['## Native 能力资产治理'], '开发规范章节');
requireIncludes('docs/QUALITY.md', ['lint:data', 'verify:native'], '质量门禁入口');
requireIncludes('docs/OPERATIONS.md', ['bootstrap:native', 'verify:native', 'env:clean'], '运维命令说明');
requireIncludes('apps/frontend/AGENTS.md', ['Empty State'], '前端空状态规则');
requireIncludes('apps/backend/AGENTS.md', ['System Assets', 'bootstrap:native'], '后端资产治理规则');
requireIncludes('.github/PULL_REQUEST_TEMPLATE.md', ['数据真实性'], '数据真实性确认项');
requireIncludes('scripts/check-pr-governance.mjs', ['数据真实性'], 'PR 数据治理门禁');

// 2. 脚本入口与 CI
if (!exists('package.json')) {
  errors.push('缺少 package.json');
} else {
  const pkg = JSON.parse(read('package.json'));
  if (!pkg.scripts?.['lint:data']) errors.push('package.json 缺少 lint:data 脚本');
  if (!pkg.scripts?.['bootstrap:native']) errors.push('package.json 缺少 bootstrap:native 脚本');
  if (!pkg.scripts?.['verify:native']) errors.push('package.json 缺少 verify:native 脚本');
  if (String(pkg.scripts?.['seed:demo'] ?? '').length > 0) {
    errors.push('package.json 不得保留 seed:demo 演示数据入口');
  }
  if (!String(pkg.scripts?.['check:all'] ?? '').includes('lint:data')) {
    errors.push('package.json check:all 必须包含 lint:data');
  }
}
requireIncludes(
  '.github/workflows/ci.yml',
  ['pnpm check:all', 'AGENT_PROVIDER: sandbox'],
  'CI 数据治理运行环境',
);

// 3. 系统内置资产（System Assets）清单与真实性
requireIncludes(
  'scripts/bootstrap-native-assets.mjs',
  [
    'assets/native',
    '/api/models/providers',
    '/api/models',
    '/api/sandbox/skills',
    '/api/sandbox/connectors',
    '/api/sandbox/agents',
    '/api/workflows',
    '/api/applications',
    "assetKind: 'system'",
  ],
  '系统资产安装入口',
);
requireIncludes(
  'scripts/verify-native-e2e.mjs',
  [
    'wf_enterprise_data_analysis',
    'wf_deep_research',
    'wf_smart_document_processing',
    'analyze_spreadsheet',
    'parse_document',
    'search_web',
  ],
  'Native 真实端到端验收覆盖',
);
if (!exists('assets/native/model.json')) {
  errors.push('缺少系统模型资产 assets/native/model.json');
} else {
  const model = JSON.parse(read('assets/native/model.json'));
  if (model.assetKind !== 'system') errors.push('系统模型资产必须标记 assetKind=system');
  if (model.provider !== 'deepseek') errors.push('系统模型资产必须使用真实模型供应商配置');
  if (typeof model.apiKeyEnvRef !== 'string' || !model.apiKeyEnvRef.includes('API_KEY')) {
    errors.push('系统模型资产必须通过环境变量引用密钥，不得保存明文密钥');
  }
}
const requiredSkills = [
  'skill_task_coordination',
  'skill_excel_data_analysis',
  'skill_pdf_document_processing',
  'skill_word_report_generation',
  'skill_data_visualization',
  'skill_web_research',
];
for (const skillId of requiredSkills) {
  const metaPath = `assets/native/skills/${skillId}/skill.json`;
  const skillPath = `assets/native/skills/${skillId}/SKILL.md`;
  if (!exists(metaPath) || !exists(skillPath)) {
    errors.push(`缺少系统 Skill 资产: ${skillId}`);
    continue;
  }
  if (read(skillPath).trim().length < 80) {
    errors.push(`系统 Skill ${skillId} 的 SKILL.md 内容过短，缺少真实操作规范`);
  }
}
const requiredAgents = [
  'agent_chief_coordinator',
  'agent_data_analyst',
  'agent_research_analyst',
  'agent_document_writer',
];
for (const agentId of requiredAgents) {
  const file = `assets/native/agents/${agentId}.json`;
  if (!exists(file)) {
    errors.push(`缺少系统 Agent 资产: ${file}`);
    continue;
  }
  const agent = JSON.parse(read(file));
  if (agent.assetKind !== 'system') errors.push(`${file} 必须标记 assetKind=system`);
  if (!agent.modelConfigId) errors.push(`${file} 缺少真实模型配置 modelConfigId`);
  if (!Array.isArray(agent.connectorIds) || agent.connectorIds.length === 0) {
    errors.push(`${file} 缺少真实 Connector 工具权限`);
  }
  if (!Array.isArray(agent.allowedToolNames) || agent.allowedToolNames.length === 0) {
    errors.push(`${file} 缺少 allowedToolNames 授权清单`);
  }
}
const workflowFiles = [
  'assets/native/workflows/enterprise-data-analysis.mjs',
  'assets/native/workflows/deep-research.mjs',
  'assets/native/workflows/smart-document-processing.mjs',
];
for (const file of workflowFiles) {
  if (!exists(file)) errors.push(`缺少系统工作流资产: ${file}`);
}
const applicationFiles = [
  'assets/native/applications/app_enterprise_data_analyst.json',
  'assets/native/applications/app_deep_research_assistant.json',
  'assets/native/applications/app_smart_document_assistant.json',
];
for (const file of applicationFiles) {
  if (!exists(file)) errors.push(`缺少系统应用资产: ${file}`);
}

// 4. 后端：真实 MCP/Connector 执行、禁止模拟实现与历史演示入口
requireIncludes(
  'apps/backend/src/modules/sandbox.controller.ts',
  ["@Post('connectors')", "@Put('connectors/:id')", "@Delete('connectors/:id')"],
  '用户 Connector 管理接口',
);
requireIncludes(
  'apps/backend/src/modules/sandbox.service.ts',
  ['NativeAgentRuntimeService', 'resolveRuntime', 'runtime.runAgent'],
  'Playground 复用统一 Native 运行时',
);
requireIncludes(
  'apps/backend/src/runtime/agent/native/native-agent-runtime.service.ts',
  [
    'resolveAgent',
    'resolveModel',
    'composeInstructions',
    'createServersForAgent',
    'withConnectedMcpServers',
  ],
  '统一 Native Agent 配置解析与共享执行器',
);
requireIncludes(
  'apps/backend/src/runtime/agent/native/native-agent.provider.ts',
  ['NativeAgentRuntimeService', 'resolveRuntime', 'exportWorkspaceArtifacts', 'runtime.runAgent'],
  'Native Provider 复用统一运行时并导出工作区产物',
);
requireIncludes(
  'apps/backend/src/runtime/agent/native/native-main-agent.adapter.ts',
  ['NativeAgentRuntimeService', 'resolveAgent', 'materializeWorkspaceInputs', 'listWorkspaceOutputs'],
  '主 Agent 统一配置加载、工作区输入与产物回传',
);
requireIncludes(
  'apps/backend/src/runtime/agent/native/mcp-connector.registry.ts',
  [
    'conn_filesystem',
    'conn_office_tools',
    'conn_web_research',
    'createServersForAgent',
    'listConnectors',
  ],
  '真实 MCP Connector 注册与发现',
);
requireIncludes(
  'apps/backend/src/tools/native-tools-mcp.ts',
  [
    'parse_document',
    'analyze_spreadsheet',
    'create_report_document',
    'create_chart',
    'fetch_url',
    'search_web',
  ],
  '真实 Office/Web MCP 工具实现',
);
requireIncludes(
  'apps/backend/src/modules/document-parser.service.ts',
  ['extractHtmlTables'],
  'DOCX 真实表格解析',
);
if (exists('apps/backend/src/modules/models.service.ts') && read('apps/backend/src/modules/models.service.ts').includes('ensureDefaultProviders')) {
  errors.push('apps/backend/src/modules/models.service.ts 禁止读取时自动初始化默认供应商: ensureDefaultProviders');
}
requireIncludes(
  'apps/backend/src/modules/users.service.ts',
  ["NODE_ENV === 'production'"],
  '本地开发身份生产隔离',
);

const sandboxService = read('apps/backend/src/modules/sandbox.service.ts');
for (const banned of ['ensureDefaultsSeeded', 'defaultsSeeded', 'seedDemoData']) {
  if (sandboxService.includes(banned)) {
    errors.push(`sandbox.service.ts 不得保留自动/演示种子逻辑（发现 ${banned}）`);
  }
}
const modelsService = read('apps/backend/src/modules/models.service.ts');
for (const banned of ['SANDBOX_MODEL_CATALOG', 'ensureSeeded(']) {
  if (modelsService.includes(banned)) {
    errors.push(`models.service.ts 不得自动写入演示模型目录（发现 ${banned}）`);
  }
}
const usersService = read('apps/backend/src/modules/users.service.ts');
if (usersService.includes('demo-end-user')) {
  errors.push('users.service.ts 不得再初始化 demo-end-user 演示身份');
}

const forbiddenBackendTokens = [
  { token: 'builtin-mock', hint: '模拟 Connector 类型' },
  { token: 'BUILTIN_SANDBOX_CONNECTORS', hint: 'Sandbox 模拟连接器清单' },
  { token: 'sandbox.fixtures', hint: '历史演示 fixtures' },
  { token: 'assertDemoDataAllowed', hint: '历史演示种子守卫' },
  { token: 'seedDemoPresets', hint: '应用演示预设种子' },
  { token: 'ALL_PRESET_APP_SEEDS', hint: '生产包内演示预设' },
  { token: 'IsolatedMockSystems', hint: 'agent-test-service 内存 Mock 系统' },
  { token: 'mock-systems', hint: 'agent-test-service 内存 Mock 系统' },
  { token: 'agent-test-service', hint: '生产后端不得耦合测试服务' },
  { token: "Post('demo-seed')", hint: '历史演示数据入口' },
];
for (const file of walkFiles('apps/backend/src', ['.ts'])) {
  if (file.endsWith('.test.ts')) continue;
  const content = read(file);
  for (const rule of forbiddenBackendTokens) {
    if (content.includes(rule.token)) {
      errors.push(`${file}: 生产后端禁止包含${rule.hint}（${rule.token}）`);
    }
  }
}

// 5. 生产包不得再导出/承载测试预设
if (exists('packages/workflow-dsl/src/presets')) {
  errors.push('packages/workflow-dsl/src/presets 不得保留在生产包内，测试预设应位于 tests/fixtures');
}
if (exists('packages/workflow-dsl/src/index.ts') && read('packages/workflow-dsl/src/index.ts').includes('presets/')) {
  errors.push('packages/workflow-dsl 不得再导出演示/测试预设');
}
for (const dir of ['apps/backend/src', 'apps/frontend/src', 'packages']) {
  for (const file of walkFiles(dir, ['.ts', '.tsx'])) {
    if (/\.(test|stories)\.(ts|tsx)$/.test(file)) continue;
    if (file.includes('/src/presets/')) continue;
    const content = read(file);
    if (content.includes('tests/fixtures') || content.includes('workflow-presets')) {
      errors.push(`${file}: 生产代码不得依赖测试 Fixtures`);
    }
  }
}

// 6. 测试 Fixture 隔离与真实测试资产
requireIncludes(
  'tests/fixtures/seed-e2e-fixtures.mjs',
  ['ALL_PRESET_APP_SEEDS', 'conn_outbound_business', '/api/sandbox/connectors'],
  'E2E 测试 Fixture 显式初始化',
);
requireIncludes(
  'tests/fixtures/mock-outbound-mcp-server.mjs',
  ['ListToolsRequestSchema', 'CallToolRequestSchema'],
  '测试 Fixture 真实 MCP 协议实现',
);
requireIncludes(
  'tests/e2e/global-setup.mjs',
  ['seedE2eFixtures', 'E2E_SKIP_DEMO_SEED'],
  'E2E 测试资产显式加载',
);
requireIncludes(
  'scripts/cleanup-test-data.mjs',
  [
    'localHosts',
    '已拒绝执行',
    'DELETE FROM applications;',
    'DELETE FROM sandbox_models;',
    'DELETE FROM sandbox_skills;',
    'DELETE FROM sandbox_connectors;',
  ],
  '本地清理范围与归属保护',
);

// 7. 前端：业务代码禁止演示硬编码 / Mock 回退 / 模拟连接器文案
const frontendFiles = walkFiles('apps/frontend/src', ['.ts', '.tsx']).filter(
  (file) => !/\.(test|stories)\.(ts|tsx)$/.test(file),
);
const forbiddenFrontend = [
  { pattern: /\bPRESET_MODELS\b/, hint: '硬编码示例模型列表' },
  { pattern: /allowedApiKeyEnvRefs\s*\?\?\s*\[[^\]]/, hint: '硬编码能力白名单回退' },
  { pattern: /\bSANDBOX_MODEL_CATALOG\b/, hint: '示例模型目录' },
  { pattern: /\bdemo-end-user\b/, hint: '演示身份硬编码' },
  { pattern: /builtin-mock/, hint: '模拟 Connector 类型' },
  { pattern: /MCP 扩展预留位/, hint: '连接器模拟/预留文案' },
  {
    pattern: /from\s+['"][^'"]*(?:mock|fixtures?|demo-data|sample-data)[^'"]*['"]/i,
    hint: '业务代码引入 Mock/Fixture/Demo 数据',
  },
];
for (const file of frontendFiles) {
  const content = read(file);
  for (const rule of forbiddenFrontend) {
    if (rule.pattern.test(content)) {
      errors.push(`${file}: 禁止${rule.hint}`);
    }
  }
}
for (const file of walkFiles('apps/frontend/src', ['.ts', '.tsx', '.json'])) {
  const base = path.basename(file);
  if (/(?:mock|fixture|demo-data|sample-data)/i.test(base) && !/\.(test|stories)\./.test(base)) {
    errors.push(`${file}: 测试/Mock 资产必须位于测试或 Storybook 文件，不得混入业务代码`);
  }
}

// 8. 生产 app 不得依赖隔离测试服务
for (const dir of ['apps/backend/src', 'apps/frontend/src']) {
  for (const file of walkFiles(dir, ['.ts', '.tsx'])) {
    if (/\.(test|stories)\.(ts|tsx)$/.test(file)) continue;
    if (read(file).includes('agent-test-service')) {
      errors.push(`${file}: 生产应用不得耦合 agent-test-service`);
    }
  }
}

if (errors.length > 0) {
  console.error(`\n[lint:data] 发现 ${errors.length} 项资产/数据治理违规:\n`);
  for (const error of errors) console.error('  - ' + error);
  process.exit(1);
}

console.log(
  `[lint:data] 通过（校验 ${frontendFiles.length} 个前端业务文件、Native System Assets、真实 Connector 接线、测试 Fixtures 隔离与治理文档）`,
);
