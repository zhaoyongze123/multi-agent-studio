#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const required = [
  'AGENTS.md',
  'README.md',
  'apps/frontend/AGENTS.md',
  'apps/backend/AGENTS.md',
  'packages/AGENTS.md',
  'apps/agent-test-service/AGENTS.md',
  '.github/CODEOWNERS',
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.github/workflows/ci.yml',
  'scripts/check-pr-governance.mjs',
  'scripts/check-data-governance.mjs',
  'scripts/check-official-ui.mjs',
  'apps/frontend/components.json',
  'docs/design-system/registry-policy.json',
  'docs/design-system/ui-component-manifest.json',
  'tests/e2e/official-ui-baseline.spec.ts',
  '.agents/skills/upstream-reuse/SKILL.md',
  '.agents/skills/documentation-maintenance/SKILL.md',
  '.agents/skills/application-first/SKILL.md',
  '.agents/skills/upstream-integration/SKILL.md',
  '.agents/skills/adapter-design/SKILL.md',
  '.agents/skills/architecture-review/SKILL.md',
  '.agents/skills/product-acceptance/SKILL.md',
  '.agents/skills/code-cleanup/SKILL.md',
  '.agents/skills/assistant-ui/SOURCE.md',
  '.agents/skills/assistant-ui/SKILL.md',
  '.agents/skills/assistant-ui-runtime/SKILL.md',
  '.agents/skills/assistant-ui-primitives/SKILL.md',
  '.agents/skills/assistant-ui-elements/SKILL.md',
  '.agents/skills/assistant-ui-setup/SKILL.md',
  '.agents/skills/assistant-ui-markdown/SKILL.md',
  '.agents/skills/assistant-ui-streaming/SKILL.md',
  '.agents/skills/assistant-ui-thread-list/SKILL.md',
  '.agents/skills/assistant-ui-tools/SKILL.md',
  '.agents/skills/assistant-ui-update/SKILL.md',
  '.agents/skills/shadcn/SKILL.md',
  '.agents/skills/shadcn/SOURCE.md',
  '.agents/skills/shadcn-admin/SKILL.md',
  '.agents/skills/shadcn-admin/references/upstream.md',
  '.agents/skills/shadcn-admin/references/source-map.md',
  '.agents/skills/shadcn-admin/references/integration.md',
  '.agents/skills/shadcn-admin/references/backend-adapter.md',
  '.agents/skills/shadcn-admin/references/acceptance.md',
  '.agents/skills/shadcn-admin/evals/evals.json',
  '.agents/skills-lock.json',
  'docs/README.md',
  'docs/PRODUCT.md',
  'docs/ARCHITECTURE.md',
  'docs/DEVELOPMENT.md',
  'docs/FRONTEND_WORKFLOW.md',
  'docs/DESIGN.md',
  'docs/CONTRACTS.md',
  'docs/QUALITY.md',
  'docs/DATA_GOVERNANCE.md',
  'docs/OPERATIONS.md',
  'docs/contracts/core-contracts.md',
  'docs/contracts/execution-reliability.md',
  'docs/contracts/workbench-platform-gaps.md',
  'docs/design-system/asset-registry.json',
  'docs/design-system/capability-ownership.json',
  'docs/adr/0001-tech-stack.md',
  'docs/adr/0002-reuse-and-governance.md',
  'docs/adr/0003-layered-governance.md',
  'docs/adr/0004-dual-portal-and-conversation-domain.md',
  'docs/adr/0005-assistant-ui-and-message-parts.md',
  'docs/adr/0006-isolated-agent-sdk-runtime.md',
  'docs/adr/0007-main-agent-conversation-orchestration.md',
  'docs/adr/0008-upstream-chat-application-architecture.md',
  'docs/adr/0009-agent-first-engineering-knowledge.md',
  'docs/adr/0012-admin-full-app-host-migration.md',
  'docs/upstream/shadcn-admin/MIGRATION-READINESS.md',
  'docs/upstream/shadcn-admin/SOURCE.md',
  'docs/upstream/REFERENCES.md',
  'docs/upstream/openai-agents-sdk/SOURCE.md',
  'docs/upstream/openai-agents-sdk/CAPABILITIES.md',
  'docs/upstream/openai-agents-sdk/API-MAPPING.md',
  'docs/upstream/openai-agents-sdk/ARCHITECTURE.md',
  'docs/upstream/openai-agents-sdk/VERIFICATION.md',
  'examples/native-agent-poc/README.md'
];
const errors = [];
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// Discover all maintained docs, including newly added files. ADRs are historical and
// need not be direct map entries, but still must have valid relative links.
function walkMarkdown(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = dir + '/' + entry.name;
    return entry.isDirectory() ? walkMarkdown(rel) : entry.name.endsWith('.md') ? [rel] : [];
  });
}
const docs = walkMarkdown('docs');
const skillDocs = fs
  .readdirSync(path.join(root, '.agents/skills'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => `.agents/skills/${d.name}/SKILL.md`)
  .filter((rel) => fs.existsSync(path.join(root, rel)));
const checkedFiles = [...new Set([...required, ...docs, ...skillDocs])];
const links = new Map();

for (const file of checkedFiles) {
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    errors.push('Missing governance file: ' + file);
    continue;
  }
  const content = fs.readFileSync(absolute, 'utf8');
  if (!content.trim()) errors.push('Empty governance file: ' + file);
  if (!file.endsWith('.md')) continue;
  if (file.startsWith('.agents/skills/') && file.endsWith('/SKILL.md')) {
    const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fmMatch || !/^name:\s*\S+/m.test(fmMatch[1]) || !/^description:\s*\S+/m.test(fmMatch[1])) {
      errors.push(file + ': SKILL.md must declare YAML frontmatter with name and description');
    }
    // Upstream-synced assistant-ui skills are kept verbatim and may link to optional sibling modules not installed here.
    if (file.startsWith('.agents/skills/assistant-ui')) continue;
  }
  const targets = [];
  links.set(file, targets);
  for (const match of content.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = match[1];
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    if (href.startsWith('file:')) {
      errors.push(file + ': non-portable link ' + href);
      continue;
    }
    const target = path.resolve(path.dirname(absolute), href.split('#')[0]);
    if (target.startsWith(root + path.sep)) targets.push(path.relative(root, target).split(path.sep).join('/'));
    if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) {
      errors.push(file + ': invalid link ' + href);
    }
  }
}

const rootRules = read('AGENTS.md');
for (const ref of ['docs/PRODUCT.md', 'docs/ARCHITECTURE.md', 'docs/DEVELOPMENT.md',
  'docs/FRONTEND_WORKFLOW.md', 'docs/DESIGN.md', 'docs/CONTRACTS.md', 'docs/QUALITY.md', 'docs/DATA_GOVERNANCE.md',
  'docs/OPERATIONS.md', 'docs/README.md']) {
  if (!rootRules.includes(ref)) errors.push('Root rules must index ' + ref);
}
if (rootRules.split('\n').length > 100) errors.push('Root AGENTS.md exceeds 100 lines; route detailed knowledge to docs');
for (const file of required.filter((p) => p.endsWith('/AGENTS.md'))) {
  if (read(file).split('\n').length > 60) errors.push(file + ': local AGENTS exceeds 60 lines');
  if (Buffer.byteLength(rootRules + read(file), 'utf8') > 32 * 1024) errors.push(file + ': instruction chain exceeds 32 KiB');
}
const visited = new Set();
function visit(file) {
  if (visited.has(file)) return;
  visited.add(file);
  for (const target of links.get(file) ?? []) {
    if (target.startsWith('docs/') && target.endsWith('.md')) visit(target);
  }
}
visit('docs/README.md');
for (const file of docs) {
  if (!file.startsWith('docs/adr/') && !visited.has(file)) errors.push('Unindexed document: ' + file);
}
const frontendRules = read('apps/frontend/AGENTS.md');
if (!frontendRules.includes('docs/FRONTEND_WORKFLOW.md')) {
  errors.push('Frontend AGENTS.md must route mandatory frontend workflow.');
}
for (const term of [
  'TanStack Query', 'Zustand', 'assistant-ui', 'AI Elements',
  'Streamdown', 'React Flow', 'ELK',
]) {
  if (!frontendRules.includes(term)) {
    errors.push('Frontend AGENTS.md must define capability owner: ' + term);
  }
}
for (const term of ['shadcn', 'shadcn-admin', 'rules/chat.md']) {
  if (!frontendRules.includes(term)) {
    errors.push('Frontend AGENTS.md must route skill and scope boundary: ' + term);
  }
}
for (const term of ['shadcn', 'shadcn-admin', 'rules/chat.md']) {
  if (!rootRules.includes(term)) {
    errors.push('Root AGENTS.md must route skill and Chat scope boundary: ' + term);
  }
}

const reusePolicy = read('docs/DEVELOPMENT.md');
for (const heading of [
  '开发前复用审查', '自研例外', '复用后的淘汰要求', '验收标准', '上游样式与主题集成要求', 'L5 系统/应用', 'L4 子系统',
]) {
  if (!reusePolicy.includes(heading)) {
    errors.push('DEVELOPMENT.md missing mandatory section: ' + heading);
  }
}

const pullRequestTemplate = read('.github/PULL_REQUEST_TEMPLATE.md');
for (const heading of ['复用审查', '前端流程证据', '自研例外', '实际验收证据']) {
  if (!pullRequestTemplate.includes(heading)) {
    errors.push('PR template missing mandatory section: ' + heading);
  }
}
for (const field of [
  '上游方案', '锁定版本', '旧实现', '独立架构', '复用层级',
  '前端流程证据', 'Skill 与上下文', '上游检索与选择', 'CLI 安装与差异',
  '业务接入与淘汰', '浏览器验收', 'ui-component-manifest.json',
]) {
  if (!pullRequestTemplate.includes(field)) {
    errors.push('PR template missing reuse evidence field: ' + field);
  }
}
if (!pullRequestTemplate.includes('数据真实性')) {
  errors.push('PR template missing mandatory data authenticity / demo-data governance confirmation.');
}

const ciWorkflow = read('.github/workflows/ci.yml');
if (!ciWorkflow.includes('node scripts/check-pr-governance.mjs')) {
  errors.push('CI workflow must run the PR reuse evidence gate.');
}
if (!ciWorkflow.includes("E2E_VISUAL: '1'")) {
  errors.push('CI workflow must enable official UI visual regression in E2E (E2E_VISUAL=1).');
}
const prGate = read('scripts/check-pr-governance.mjs');
for (const term of ['GITHUB_EVENT_PATH', '复用审查', '前端流程证据', 'ui-component-manifest.json', '自研例外', '实际验收证据']) {
  if (!prGate.includes(term)) errors.push('PR reuse evidence gate missing check: ' + term);
}
const rootPkgForUi = JSON.parse(read('package.json'));
if (!String(rootPkgForUi.scripts?.['check:all'] ?? '').includes('pnpm lint:ui')) {
  errors.push('package.json check:all must include pnpm lint:ui.');
}
if (!rootPkgForUi.scripts?.['test:visual']) {
  errors.push('package.json must expose test:visual.');
}
const designDoc = read('docs/DESIGN.md');
for (const term of ['Official-first UI 开发工作流', '禁止行为', '业务扩展边界', 'ui-component-manifest.json', 'registry-policy.json']) {
  if (!designDoc.includes(term)) errors.push('DESIGN.md missing Official-first UI workflow rule: ' + term);
}
const rootRulesForUi = read('AGENTS.md');
for (const term of ['Official-first UI 开发工作流', '.agents/skills/shadcn/SKILL.md', 'shadcn@4.24.1', 'lint:ui']) {
  if (!rootRulesForUi.includes(term)) errors.push('AGENTS.md missing Official-first UI workflow token: ' + term);
}

if (!errors.length) {
  try {
    const registry = JSON.parse(read('docs/design-system/asset-registry.json'));
    if (!Array.isArray(registry.assets) || registry.assets.length === 0) {
      errors.push('asset-registry.json must contain a non-empty assets array');
    } else {
      const assetIds = new Set();
      for (const item of registry.assets) {
        for (const key of ['id', 'upstream', 'license', 'strategy', 'status']) {
          if (!item[key]) {
            errors.push(`asset-registry.json entry missing required field "${key}"`);
          }
        }
        if (item.id) {
          if (assetIds.has(item.id)) errors.push('Duplicate asset id: ' + item.id);
          assetIds.add(item.id);
        }
        if (item.tailwindIntegration) {
          if (typeof item.tailwindIntegration.sourceGlob !== 'string' || !item.tailwindIntegration.sourceGlob.trim()) {
            errors.push(`asset "${item.id}" tailwindIntegration must define sourceGlob`);
          }
          if (
            !Array.isArray(item.tailwindIntegration.requiredUtilityClasses) ||
            item.tailwindIntegration.requiredUtilityClasses.length === 0
          ) {
            errors.push(`asset "${item.id}" tailwindIntegration must define requiredUtilityClasses`);
          }
        }
      }

      const ownership = JSON.parse(read('docs/design-system/capability-ownership.json'));
      if (ownership.version !== '1.0.0' || ownership.defaultPolicy !== 'reuse-before-build') {
        errors.push('capability-ownership.json must declare version 1.0.0 and reuse-before-build');
      }
      if (!Array.isArray(ownership.capabilities) || ownership.capabilities.length === 0) {
        errors.push('capability-ownership.json must contain a non-empty capabilities array');
      } else {
        const requiredCapabilities = [
          'server-state', 'shared-client-state', 'local-ui-state', 'chat-runtime',
          'ai-presentation', 'markdown', 'execution-stream', 'workflow-graph',
          'graph-layout', 'base-ui', 'tables', 'forms', 'file-preview',
          'responsive-interaction', 'domain-adapters',
        ];
        const capabilityIds = new Set();
        for (const item of ownership.capabilities) {
          for (const key of ['id', 'owner', 'responsibility']) {
            if (!item[key]) errors.push(`capability-ownership.json entry missing "${key}"`);
          }
          for (const key of ['packages', 'allowedCustomCode', 'forbiddenCustomCode']) {
            if (!Array.isArray(item[key])) {
              errors.push(`capability "${item.id ?? '<unknown>'}" must define array "${key}"`);
            }
          }
          if (item.id) {
            if (capabilityIds.has(item.id)) errors.push('Duplicate capability id: ' + item.id);
            capabilityIds.add(item.id);
          }
          for (const assetId of item.assetIds ?? []) {
            if (!assetIds.has(assetId)) {
              errors.push(`capability "${item.id}" references unknown asset id "${assetId}"`);
            }
          }
        }
        for (const id of requiredCapabilities) {
          if (!capabilityIds.has(id)) errors.push('Missing required capability owner: ' + id);
        }
      }

      // Verify SHA-256 checksums for all protected verbatim upstream UI files
      const protectedEntries = registry.protectedUpstreamFiles ?? [];
      if (!Array.isArray(protectedEntries) || protectedEntries.length === 0) {
        errors.push('asset-registry.json must declare non-empty protectedUpstreamFiles for upstream source protection');
      } else {
        const registeredPaths = new Set();
        for (const entry of protectedEntries) {
          for (const key of ['path', 'assetId', 'upstreamUrl', 'license', 'sha256']) {
            if (!entry[key]) {
              errors.push(`protectedUpstreamFiles entry missing required field "${key}"`);
            }
          }
          if (entry.assetId && !assetIds.has(entry.assetId)) {
            errors.push(`protectedUpstreamFiles "${entry.path}" references unknown assetId "${entry.assetId}"`);
          }
          if (entry.path) {
            registeredPaths.add(entry.path);
            const abs = path.join(root, entry.path);
            if (!fs.existsSync(abs)) {
              errors.push(`Protected upstream file missing on disk: ${entry.path}`);
            } else {
              const actualHash = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
              if (actualHash !== entry.sha256) {
                errors.push(
                  `Protected upstream file modified without registry approval: ${entry.path} ` +
                    `(expected ${entry.sha256.slice(0, 12)}..., got ${actualHash.slice(0, 12)}...)`,
                );
              }
            }
          }
        }

        const upstreamDir = path.join(root, 'apps/frontend/src/components/ui/upstream');
        if (fs.existsSync(upstreamDir)) {
          const walkUpstream = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
              const abs = path.join(dir, entry.name);
              if (entry.isDirectory()) {
                walkUpstream(abs);
                continue;
              }
              if (!/\.(ts|tsx)$/.test(entry.name) || /\.stories\.|\.test\./.test(entry.name)) continue;
              const rel = path.relative(root, abs).split(path.sep).join('/');
              if (!registeredPaths.has(rel)) {
                errors.push(`Unregistered upstream file in protected directory: ${rel}`);
              }
            }
          };
          walkUpstream(upstreamDir);
        }

        // 上游版本锁定：npm 实际版本、registry 快照与变体必须与资产登记一致，避免哈希只能证明“未改动”却无法证明“来自正确版本”
        const frontendPkg = JSON.parse(read('apps/frontend/package.json'));
        const lockfile = read('pnpm-lock.yaml');
        const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const declaredNpmVersion = (spec) => String(spec ?? '').replace(/^[^\d]*/, '');
        const verifyNpmPin = (pkgName, expectedVersion, context) => {
          const spec = frontendPkg.dependencies?.[pkgName] ?? frontendPkg.devDependencies?.[pkgName];
          if (!spec) {
            errors.push(`${context}: ${pkgName} is not declared in apps/frontend/package.json`);
            return;
          }
          if (declaredNpmVersion(spec) !== expectedVersion) {
            errors.push(
              `${context}: apps/frontend/package.json declares ${pkgName}@${spec}, expected locked version ${expectedVersion}`,
            );
          }
          const locked = new RegExp(`^\\s+'?${escapeRegex(pkgName)}@${escapeRegex(expectedVersion)}'?:`, 'm');
          if (!locked.test(lockfile)) {
            errors.push(`${context}: pnpm-lock.yaml does not lock ${pkgName}@${expectedVersion}`);
          }
        };
        for (const asset of registry.assets) {
          if (!asset.versionLock) continue;
          const { npmPackage, npmVersion, companionPackages, registrySnapshot } = asset.versionLock;
          if (!npmPackage || !npmVersion) {
            errors.push(`asset "${asset.id}" versionLock must define npmPackage and npmVersion`);
            continue;
          }
          verifyNpmPin(npmPackage, npmVersion, `asset "${asset.id}" versionLock`);
          for (const [pkgName, version] of Object.entries(companionPackages ?? {})) {
            verifyNpmPin(pkgName, String(version), `asset "${asset.id}" versionLock companion`);
          }
          if (asset.id === 'assistant-ui-elements') {
            for (const key of [
              'id',
              'baseUrl',
              'capturedAt',
              'style',
              'variant',
              'alignedSourceTag',
              'alignedSourceCommit',
            ]) {
              if (!registrySnapshot?.[key]) {
                errors.push(`asset "assistant-ui-elements" versionLock.registrySnapshot missing "${key}"`);
              }
            }
          }
        }
        const assistantUiSnapshot = registry.assets.find((a) => a.id === 'assistant-ui-elements')?.versionLock
          ?.registrySnapshot;
        for (const entry of protectedEntries) {
          if (entry.assetId !== 'assistant-ui-elements') continue;
          for (const key of ['registryStyle', 'variant', 'sourceSnapshot']) {
            if (!entry[key]) {
              errors.push(`protectedUpstreamFiles "${entry.path}" missing "${key}"`);
            }
          }
          if (assistantUiSnapshot?.variant && entry.variant && entry.variant !== assistantUiSnapshot.variant) {
            errors.push(
              `protectedUpstreamFiles "${entry.path}" variant "${entry.variant}" differs from asset snapshot variant "${assistantUiSnapshot.variant}"`,
            );
          }
        }
      }

      // Verify .agents/skills-lock.json integrity, upstream revisions, protected hashes & exclusive capabilities
      const skillsLock = JSON.parse(read('.agents/skills-lock.json'));
      if (skillsLock.scope !== 'coding-agent-skills-only' || !Array.isArray(skillsLock.skills) || skillsLock.skills.length === 0) {
        errors.push('.agents/skills-lock.json must declare scope "coding-agent-skills-only" and non-empty skills array');
      } else {
        const diskSkillDirs = fs
          .readdirSync(path.join(root, '.agents/skills'), { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort();
        const lockNames = new Set();
        const capabilityOwners = new Map();

        for (const skill of skillsLock.skills) {
          for (const key of ['name', 'sourceType', 'repository', 'revision', 'sourcePath', 'localPath', 'license', 'sha256', 'scope']) {
            if (!skill[key]) {
              errors.push(`skills-lock.json entry "${skill.name ?? '<unknown>'}" missing required field "${key}"`);
            }
          }
          if (!Array.isArray(skill.exclusiveCapabilities) || !Array.isArray(skill.compatibleWith) || !Array.isArray(skill.references)) {
            errors.push(`skills-lock.json entry "${skill.name ?? '<unknown>'}" must define array fields exclusiveCapabilities, compatibleWith, references`);
            continue;
          }
          if (lockNames.has(skill.name)) {
            errors.push(`Duplicate skill in skills-lock.json: ${skill.name}`);
          }
          lockNames.add(skill.name);

          const skillMdRel = `${skill.localPath}/SKILL.md`;
          const skillMdAbs = path.join(root, skillMdRel);
          if (!fs.existsSync(skillMdAbs)) {
            errors.push(`Skill SKILL.md missing on disk: ${skillMdRel}`);
          } else {
            const actual = crypto.createHash('sha256').update(fs.readFileSync(skillMdAbs)).digest('hex');
            if (actual !== skill.sha256) {
              errors.push(`Skill SKILL.md sha256 mismatch for ${skill.name}: expected ${skill.sha256.slice(0, 12)}..., got ${actual.slice(0, 12)}...`);
            }
          }

          for (const refRel of skill.references) {
            if (!fs.existsSync(path.join(root, refRel))) {
              errors.push(`Skill "${skill.name}" missing declared reference file: ${refRel}`);
            }
          }

          if (skill.sourceType === 'official-upstream') {
            if (!/^[0-9a-f]{40}$/i.test(skill.revision)) {
              errors.push(`Official upstream skill "${skill.name}" must pin a 40-char commit SHA revision, got "${skill.revision}"`);
            }
            for (const pf of skill.protectedFiles ?? []) {
              const abs = path.join(root, pf.path);
              if (!fs.existsSync(abs)) {
                errors.push(`Protected skill file missing on disk: ${pf.path}`);
              } else {
                const actual = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
                if (actual !== pf.sha256) {
                  errors.push(`Protected upstream skill file modified: ${pf.path}`);
                }
              }
            }
          }

          for (const cap of skill.exclusiveCapabilities) {
            if (capabilityOwners.has(cap)) {
              errors.push(`Skill exclusiveCapabilities conflict on "${cap}": claimed by both "${capabilityOwners.get(cap)}" and "${skill.name}"`);
            } else {
              capabilityOwners.set(cap, skill.name);
            }
          }
        }

        for (const dirName of diskSkillDirs) {
          if (!lockNames.has(dirName)) {
            errors.push(`Unregistered skill directory in .agents/skills/: ${dirName}`);
          }
        }
      }
    }
  } catch (err) {
    errors.push('Invalid governance JSON: ' + String(err));
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(
  '[lint:governance] ' + required.length +
  ' required files, indexed docs, instruction budgets, reuse policy, PR evidence and upstream integrity verified. ' +
  'Semantic code reuse still requires independent review.',
);
