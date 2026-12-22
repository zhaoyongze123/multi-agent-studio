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
  ['## 数据分类', '## 强制规则', '## 当前清单', '## 门禁与验证'],
  '治理章节',
);
requireIncludes('docs/README.md', ['DATA_GOVERNANCE.md'], '知识地图索引');
requireIncludes('AGENTS.md', ['docs/DATA_GOVERNANCE.md'], '根规则索引');
requireIncludes('docs/DEVELOPMENT.md', ['## 数据真实性与演示数据治理'], '开发规范章节');
requireIncludes('docs/QUALITY.md', ['lint:data'], '质量门禁入口');
requireIncludes('docs/OPERATIONS.md', ['seed:demo', 'env:clean'], '运维命令说明');
requireIncludes('apps/frontend/AGENTS.md', ['Empty State'], '前端空状态规则');
requireIncludes('apps/backend/AGENTS.md', ['assertDemoDataAllowed'], '后端演示种子守卫规则');
requireIncludes('.github/PULL_REQUEST_TEMPLATE.md', ['数据真实性'], '数据真实性确认项');
requireIncludes('scripts/check-pr-governance.mjs', ['数据真实性'], 'PR 数据治理门禁');

// 2. 脚本入口与 CI
if (!exists('package.json')) {
  errors.push('缺少 package.json');
} else {
  const pkg = JSON.parse(read('package.json'));
  if (!pkg.scripts?.['lint:data']) errors.push('package.json 缺少 lint:data 脚本');
  if (!String(pkg.scripts?.['check:all'] ?? '').includes('lint:data')) {
    errors.push('package.json check:all 必须包含 lint:data');
  }
}
requireIncludes(
  '.github/workflows/ci.yml',
  ['pnpm check:all', 'AGENT_PROVIDER: sandbox'],
  'CI 数据治理运行环境',
);
const ciWorkflow = read('.github/workflows/ci.yml');
if (ciWorkflow.includes('seed:demo') && !ciWorkflow.includes('AGENT_PROVIDER: sandbox')) {
  errors.push('CI 中 seed:demo 必须运行在 AGENT_PROVIDER=sandbox 隔离环境');
}

// 3. 后端：生产守卫、禁止读取时自动种子
requireIncludes(
  'apps/backend/src/common/demo-data.ts',
  ["NODE_ENV === 'production'", 'assertDemoDataAllowed', 'resolveAgentProviderMode'],
  '演示数据生产守卫',
);
requireIncludes(
  'apps/backend/src/modules/applications.service.ts',
  ['assertDemoDataAllowed()'],
  '应用演示预设生产守卫',
);
requireIncludes(
  'apps/backend/src/modules/sandbox.controller.ts',
  ["@Post('demo-seed')", 'assertDemoDataAllowed()'],
  'Sandbox 演示数据显式入口与生产守卫',
);
requireIncludes(
  'apps/backend/src/modules/sandbox.service.ts',
  ['seedDemoData', "from './sandbox.fixtures.js'"],
  'Sandbox 演示数据显式加载',
);
requireIncludes(
  'apps/backend/src/modules/sandbox.fixtures.ts',
  ['BUILTIN_SANDBOX_CONNECTORS', 'buildSandboxDemoModels', 'buildSandboxDemoSkills'],
  'Sandbox 独立测试资产定义',
);
requireIncludes(
  'apps/backend/src/modules/models.service.ts',
  ['ensureDefaultProviders'],
  '模型供应商初始化',
);
requireIncludes(
  'apps/backend/src/modules/users.service.ts',
  ["NODE_ENV === 'production'"],
  '本地开发身份生产隔离',
);

const sandboxService = read('apps/backend/src/modules/sandbox.service.ts');
for (const banned of ['ensureDefaultsSeeded', 'defaultsSeeded']) {
  if (sandboxService.includes(banned)) {
    errors.push(`sandbox.service.ts 不得在读取路径自动写入演示数据（发现 ${banned}）`);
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

// 演示预设与 Sandbox mock 资产只允许出现在显式种子/独立 fixtures 与测试中
for (const file of walkFiles('apps/backend/src', ['.ts'])) {
  if (file.endsWith('.test.ts')) continue;
  const content = read(file);
  if (
    content.includes('ALL_PRESET_APP_SEEDS') &&
    file !== 'apps/backend/src/modules/applications.service.ts'
  ) {
    errors.push(`${file}: 演示预设仅允许在 applications.service.ts 的显式 seed 中使用`);
  }
  if (
    content.includes('BUILTIN_SANDBOX_CONNECTORS') &&
    file !== 'apps/backend/src/modules/sandbox.fixtures.ts' &&
    file !== 'apps/backend/src/modules/sandbox.service.ts'
  ) {
    errors.push(
      `${file}: Sandbox 测试连接器仅允许在 sandbox.fixtures.ts / sandbox.service.ts 中使用`,
    );
  }
  if (content.includes('IsolatedMockSystems') || content.includes('mock-systems')) {
    errors.push(`${file}: 生产后端不得包含 agent-test-service 的内存 Mock 系统`);
  }
  if (content.includes('agent-test-service')) {
    errors.push(`${file}: 生产后端不得耦合 agent-test-service`);
  }
}

// 4. 清理与种子脚本
requireIncludes(
  'scripts/seed-demo.mjs',
  ['NODE_ENV', 'production', '/api/applications/demo-seed', '/api/sandbox/demo-seed'],
  '演示数据显式入口与生产拒绝',
);
requireIncludes(
  'scripts/cleanup-test-data.mjs',
  [
    'localHosts',
    '已拒绝执行',
    'DELETE FROM applications;',
    'DELETE FROM sandbox_models;',
    'DELETE FROM sandbox_skills;',
  ],
  '本地清理范围与归属保护',
);
requireIncludes(
  'tests/e2e/global-setup.mjs',
  ['/api/sandbox/demo-seed', '/api/applications/demo-seed', 'E2E_SKIP_DEMO_SEED'],
  'E2E 测试资产显式加载',
);

// 5. 前端：业务代码禁止演示硬编码 / Mock 回退
const frontendFiles = walkFiles('apps/frontend/src', ['.ts', '.tsx']).filter(
  (file) => !/\.(test|stories)\.(ts|tsx)$/.test(file),
);
const forbiddenFrontend = [
  { pattern: /\bPRESET_MODELS\b/, hint: '硬编码示例模型列表' },
  { pattern: /allowedApiKeyEnvRefs\s*\?\?\s*\[[^\]]/, hint: '硬编码能力白名单回退' },
  { pattern: /\bSANDBOX_MODEL_CATALOG\b/, hint: '示例模型目录' },
  { pattern: /\bdemo-end-user\b/, hint: '演示身份硬编码' },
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

// 6. 生产 app 不得依赖隔离测试服务
for (const dir of ['apps/backend/src', 'apps/frontend/src']) {
  for (const file of walkFiles(dir, ['.ts', '.tsx'])) {
    if (/\.(test|stories)\.(ts|tsx)$/.test(file)) continue;
    if (read(file).includes('agent-test-service')) {
      errors.push(`${file}: 生产应用不得耦合 agent-test-service`);
    }
  }
}

if (errors.length > 0) {
  console.error(`\n[lint:data] 发现 ${errors.length} 项数据治理违规:\n`);
  for (const error of errors) console.error('  - ' + error);
  process.exit(1);
}

console.log(
  `[lint:data] 通过（校验 ${frontendFiles.length} 个前端业务文件、后端生产守卫/显式种子、清理脚本与数据治理文档）`,
);
