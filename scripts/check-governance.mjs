#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const required = [
  'AGENTS.md', 'apps/frontend/AGENTS.md', 'apps/backend/AGENTS.md',
  'packages/AGENTS.md', 'apps/agent-test-service/AGENTS.md', '.github/CODEOWNERS',
  '.github/PULL_REQUEST_TEMPLATE.md', '.github/workflows/ci.yml',
  'scripts/check-pr-governance.mjs',
  'docs/design-system/README.md', 'docs/design-system/product-design-contract.md',
  'docs/design-system/interaction-design.md', 'docs/design-system/page-patterns.md',
  'docs/design-system/component-contracts.md', 'docs/design-system/ui-design-spec.md',
  'docs/design-system/motion-system.md', 'docs/design-system/motion-primitives-capability-audit.md', 'docs/design-system/acceptance-matrix.md',
  'docs/design-system/reuse-policy.md', 'docs/design-system/capability-ownership.json',
  'docs/design-system/theme-spec.md', 'docs/design-system/asset-registry.json',
  'docs/design-system/frontend-consolidation-audit.md',
  'docs/design-system/responsive-design-spec.md',
  'apps/frontend/components.json',
  'docs/design-system/domain-patterns/README.md',
  'docs/design-system/domain-patterns/graph-editor.md',
  'docs/design-system/domain-patterns/variable-and-instruction.md',
  'docs/design-system/domain-patterns/runtime-visualization.md',
  'docs/design-system/domain-patterns/artifact-and-human.md',
  'docs/architecture/backend-architecture.md',
  'docs/contracts/execution-reliability.md',
  'docs/standards/testing-standards.md', 'docs/standards/security-standards.md',
  'docs/standards/governance-matrix.md', 'docs/standards/requirements-traceability.md',
  'docs/adr/0003-layered-governance.md', 'docs/adr/0004-dual-portal-and-conversation-domain.md',
  'docs/adr/0005-assistant-ui-and-message-parts.md',
  'docs/product/user-roles.md', 'docs/product/entity-lifecycle.md',
  'docs/design-system/page-specs/dashboard.md',
  'docs/design-system/page-specs/app-shell.md',
  'docs/design-system/page-specs/workflows.md',
  'docs/design-system/page-specs/applications.md',
  'docs/design-system/page-specs/portal-chat.md',
  'docs/design-system/page-specs/users.md',
];
const errors = [];
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

for (const file of required) {
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    errors.push('Missing governance file: ' + file);
    continue;
  }
  const content = fs.readFileSync(absolute, 'utf8');
  if (!content.trim()) errors.push('Empty governance file: ' + file);
  if (!file.endsWith('.md')) continue;
  for (const match of content.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = match[1];
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    if (href.startsWith('file:')) {
      errors.push(file + ': non-portable link ' + href);
      continue;
    }
    const target = path.resolve(path.dirname(absolute), href.split('#')[0]);
    if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) {
      errors.push(file + ': invalid link ' + href);
    }
  }
}

const rootRules = read('AGENTS.md');
for (const ref of [
  'docs/design-system/README.md',
  'docs/design-system/reuse-policy.md',
  'docs/design-system/capability-ownership.json',
  'docs/architecture/backend-architecture.md',
  'docs/contracts/execution-reliability.md',
  'docs/standards/governance-matrix.md',
]) {
  if (!rootRules.includes(ref)) errors.push('Root rules must index ' + ref);
}

const frontendRules = read('apps/frontend/AGENTS.md');
for (const term of [
  'TanStack Query', 'Zustand', 'assistant-ui', 'AI Elements',
  'Streamdown', 'React Flow', 'ELK',
]) {
  if (!frontendRules.includes(term)) {
    errors.push('Frontend AGENTS.md must define capability owner: ' + term);
  }
}

const reusePolicy = read('docs/design-system/reuse-policy.md');
for (const heading of [
  '开发前复用审查', '自研例外', '复用后的淘汰要求', '验收标准', '上游样式与主题集成要求',
]) {
  if (!reusePolicy.includes(heading)) {
    errors.push('reuse-policy.md missing mandatory section: ' + heading);
  }
}

const pullRequestTemplate = read('.github/PULL_REQUEST_TEMPLATE.md');
for (const heading of ['复用审查', '自研例外', '实际验收证据']) {
  if (!pullRequestTemplate.includes(heading)) {
    errors.push('PR template missing mandatory section: ' + heading);
  }
}
for (const field of ['上游方案', '锁定版本', '旧实现', '独立架构']) {
  if (!pullRequestTemplate.includes(field)) {
    errors.push('PR template missing reuse evidence field: ' + field);
  }
}

const ciWorkflow = read('.github/workflows/ci.yml');
if (!ciWorkflow.includes('node scripts/check-pr-governance.mjs')) {
  errors.push('CI workflow must run the PR reuse evidence gate.');
}
const prGate = read('scripts/check-pr-governance.mjs');
for (const term of ['GITHUB_EVENT_PATH', '复用审查', '自研例外', '实际验收证据']) {
  if (!prGate.includes(term)) errors.push('PR reuse evidence gate missing check: ' + term);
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
  ' required files, reuse policy, PR evidence template and capability ownership verified. ' +
  'Semantic code reuse still requires independent review.',
);
