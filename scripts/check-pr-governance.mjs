#!/usr/bin/env node
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const eventPath = process.env.GITHUB_EVENT_PATH;
if (!eventPath || !fs.existsSync(eventPath)) {
  console.log('[pr-governance] Skipped outside GitHub Actions pull_request event.');
  process.exit(0);
}

const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
if (!event.pull_request) {
  console.log('[pr-governance] Skipped: this event has no pull request payload.');
  process.exit(0);
}

const body = event.pull_request.body ?? '';
const errors = [];

function getSection(title) {
  const heading = new RegExp('^##\\s+' + title + '[^\\n]*$', 'm');
  const match = heading.exec(body);
  if (!match) return '';

  const contentStart = match.index + match[0].length;
  const nextHeading = /^##\s+/gm;
  nextHeading.lastIndex = contentStart;
  const nextMatch = nextHeading.exec(body);
  return body.slice(contentStart, nextMatch?.index ?? body.length).trim();
}

function tableRows(section) {
  return section
    .split('\n')
    .filter((line) => /^\s*\|/.test(line))
    .filter((line) => !/^\s*\|[-:|\s]+\|\s*$/.test(line));
}

const reuse = getSection('复用审查');
const exceptions = getSection('自研例外');
const evidence = getSection('实际验收证据');

for (const [title, section] of [
  ['复用审查', reuse],
  ['自研例外', exceptions],
  ['实际验收证据', evidence],
]) {
  if (!section) errors.push('PR body must contain a non-empty section: ' + title);
  if (/待填写|请填写|TODO|TBD/.test(section)) {
    errors.push('PR section "' + title + '" still contains an unfilled placeholder.');
  }
}

if (!body.includes('数据真实性')) {
  errors.push('PR body must confirm data authenticity / demo-data governance (数据真实性).');
}

const reuseRows = tableRows(reuse).slice(1);
if (!reuseRows.length) {
  errors.push('复用审查 must contain at least one completed capability row.');
} else {
  const hasEvidence = reuseRows.some((line) => {
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    return cells.length >= 6 && cells.slice(0, 6).every(Boolean) && /^(L[1-5]\b|N\/A\s+\S)/i.test(cells[1]);
  });
  if (!hasEvidence) {
    errors.push('复用审查 must identify the capability, reuse level (L1–L5 or N/A plus reason), existing code, upstream/version/API, chosen approach and evidence.');
  }
}

const evidenceRows = tableRows(evidence).slice(1);
if (!evidenceRows.length || !evidenceRows.some((line) => {
  const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
  return cells.length >= 2 && cells.filter(Boolean).length >= 2;
})) {
  errors.push('实际验收证据 must contain at least one populated evidence row.');
}

const conclusion = exceptions.match(/^\s*[-*]\s*结论\s*[:：]\s*(.+)$/m)?.[1]?.trim();
if (!conclusion || /^(填写|待填写|TODO|TBD)/.test(conclusion)) {
  errors.push('自研例外 must explicitly state a conclusion, for example "无" or "有，并说明证据".');
}

// Determine scope from the actual PR commits, not the author's checklist.
try {
  const base = event.pull_request.base?.sha;
  const head = event.pull_request.head?.sha;
  if (!/^[a-f0-9]{40}$/i.test(base ?? '') || !/^[a-f0-9]{40}$/i.test(head ?? '')) {
    throw new Error('PR base/head SHA is missing or invalid.');
  }
  const git = (...args) => execFileSync('git', args, { maxBuffer: 32 * 1024 * 1024 });
  const changed = (filter) => git(
    'diff', '--name-only', '--no-renames', ...(filter ? ['--diff-filter=' + filter] : []),
    '-z', base + '...' + head, '--',
  ).toString('utf8').split('\0').filter(Boolean);
  const all = changed();
  const frontend = all.filter((file) => file.startsWith('apps/frontend/'));
  if (frontend.length) {
    const section = getSection('前端流程证据');
    const fields = ['Skill 与上下文', '上游检索与选择', 'CLI 安装与差异', '业务接入与淘汰', '浏览器验收'];
    for (const field of fields) {
      const line = section.split('\n').find((row) => row.startsWith('- ' + field + '：') || row.startsWith('- ' + field + ':'));
      const value = line?.slice(field.length + 3).trim();
      if (!value || /待填写|请填写|TODO|TBD/i.test(value) || /^(?:N\/A|无|不适用|已完成|已检查|通过)[。.!！]?$/i.test(value)) {
        errors.push('前端流程证据 missing or incomplete: ' + field + ' (N/A requires a reason).');
      }
    }

    const productionUi = (file) => /\.(?:tsx|jsx|css)$/.test(file) && !/\.(?:test|spec|stories)\./.test(file);
    const uiChange = frontend.some((file) => file === 'apps/frontend/components.json' ||
      (file.startsWith('apps/frontend/src/') && productionUi(file)));
    const protectedChanges = changed('ACMRT').filter((file) =>
      file.startsWith('apps/frontend/src/components/ui/') &&
      /\.(?:ts|tsx|js|jsx)$/.test(file) && !/\.(?:test|spec|stories)\./.test(file));
    if (uiChange || protectedChanges.length) {
      const lock = JSON.parse(git('show', head + ':.agents/skills-lock.json').toString('utf8'));
      const pin = lock.skills.find((skill) => skill.name === 'shadcn')?.compatibleWith?.find((v) => /^shadcn@\d+\.\d+\.\d+$/.test(v));
      if (!pin) throw new Error('Missing pinned shadcn CLI companion in skills lock.');
      const cli = 'pnpm dlx ' + pin;
      if (!section.includes(cli + ' info --json')) {
        errors.push('UI changes must record the pinned CLI context command: ' + cli + ' info --json');
      }
      if (protectedChanges.length) {
        const registry = JSON.parse(git('show', head + ':docs/design-system/asset-registry.json').toString('utf8'));
        let manifest = null;
        try {
          manifest = JSON.parse(git('show', head + ':docs/design-system/ui-component-manifest.json').toString('utf8'));
        } catch {
          manifest = null;
        }
        for (const file of protectedChanges) {
          const hash = crypto.createHash('sha256').update(git('show', head + ':' + file)).digest('hex');
          const upstreamItem = registry.protectedUpstreamFiles?.find((entry) => entry.path === file);
          const manifestItem = manifest?.entries?.find((entry) => entry.path === file);
          if (upstreamItem) {
            if (!upstreamItem.assetId || !upstreamItem.upstreamUrl || !upstreamItem.license || !upstreamItem.sha256) {
              errors.push('Changed UI source must be registered in protectedUpstreamFiles: ' + file);
              continue;
            }
            if (hash !== upstreamItem.sha256) errors.push('Changed UI source hash mismatch: ' + file);
            if (!file.startsWith('apps/frontend/src/components/ui/upstream/')) {
              if (!upstreamItem.registryItem || !upstreamItem.sourceSnapshot || typeof upstreamItem.installCommand !== 'string' ||
                  !upstreamItem.installCommand.startsWith(cli + ' add ')) {
                errors.push('Base UI source requires registryItem, sourceSnapshot and pinned installCommand: ' + file);
              } else if (![upstreamItem.installCommand, upstreamItem.installCommand + ' --dry-run', upstreamItem.installCommand + ' --diff',
                cli + ' search ', cli + ' view ', cli + ' docs '].every((command) => section.includes(command))) {
                errors.push('前端流程证据 must record discovery, dry-run, diff and the registered installCommand for ' + file);
              }
            }
            continue;
          }
          if (manifestItem) {
            if (manifestItem.sha256 !== hash) errors.push('Changed UI source hash mismatch: ' + file);
            if (manifestItem.strategy === 'official-cli') {
              if (manifestItem.revision !== pin.replace(/^shadcn@/, '')) {
                errors.push('Changed base UI source must use the pinned CLI version in ui-component-manifest.json: ' + file);
              }
              const itemName = manifestItem.registryItem?.split('/').pop();
              const installCommand = itemName ? cli + ' add ' + itemName : '';
              if (!installCommand || !manifestItem.registryItem) {
                errors.push('Base UI source requires registryItem in ui-component-manifest.json: ' + file);
              } else if (![installCommand, installCommand + ' --dry-run', installCommand + ' --diff',
                cli + ' search ', cli + ' view ', cli + ' docs '].every((command) => section.includes(command))) {
                errors.push('前端流程证据 must record discovery, dry-run, diff and the registered installCommand for ' + file);
              }
            } else if (manifestItem.strategy === 'approved-extension') {
              if (!manifestItem.extensionReason || !manifestItem.exitCondition) {
                errors.push('Approved extension requires extensionReason and exitCondition in ui-component-manifest.json: ' + file);
              }
            } else {
              errors.push('Unsupported UI component strategy in manifest: ' + file);
            }
            continue;
          }
          errors.push('Changed UI source must be registered in protectedUpstreamFiles or ui-component-manifest.json: ' + file);
        }
      }
    }
  }
} catch (error) {
  errors.push('Unable to validate actual PR frontend scope: ' + String(error));
}

if (errors.length) {
  console.error('[pr-governance] Reuse audit is incomplete:');
  for (const error of errors) console.error('- ' + error);
  process.exit(1);
}

console.log('[pr-governance] PR reuse audit and acceptance evidence are present.');
