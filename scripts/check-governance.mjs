#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const required = [
  'AGENTS.md', 'apps/frontend/AGENTS.md', 'apps/backend/AGENTS.md',
  'packages/AGENTS.md', 'apps/agent-test-service/AGENTS.md', '.github/CODEOWNERS',
  'docs/design-system/README.md', 'docs/design-system/product-design-contract.md',
  'docs/design-system/interaction-design.md', 'docs/design-system/page-patterns.md',
  'docs/design-system/component-contracts.md', 'docs/design-system/ui-design-spec.md',
  'docs/design-system/motion-system.md', 'docs/design-system/acceptance-matrix.md',
  'docs/design-system/reuse-policy.md', 'docs/design-system/theme-spec.md',
  'docs/design-system/asset-registry.json', 'apps/frontend/components.json',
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
const rootRules = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
for (const ref of ['docs/design-system/README.md', 'docs/architecture/backend-architecture.md',
  'docs/contracts/execution-reliability.md', 'docs/standards/governance-matrix.md']) {
  if (!rootRules.includes(ref)) errors.push('Root rules must index ' + ref);
}
if (!errors.length) {
  try {
    const registry = JSON.parse(
      fs.readFileSync(path.join(root, 'docs/design-system/asset-registry.json'), 'utf8'),
    );
    if (!Array.isArray(registry.assets) || registry.assets.length === 0) {
      errors.push('asset-registry.json must contain a non-empty assets array');
    } else {
      for (const item of registry.assets) {
        for (const key of ['id', 'upstream', 'license', 'strategy', 'status']) {
          if (!item[key]) {
            errors.push(`asset-registry.json entry missing required field "${key}"`);
          }
        }
      }
    }
  } catch (err) {
    errors.push('Invalid JSON in docs/design-system/asset-registry.json: ' + String(err));
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('[lint:governance] ' + required.length + ' required files and their relative links verified.');
