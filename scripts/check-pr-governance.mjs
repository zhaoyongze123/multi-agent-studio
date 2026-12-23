#!/usr/bin/env node
import fs from 'node:fs';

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
const officialUi = getSection('Official-first UI');
const exceptions = getSection('自研例外');
const evidence = getSection('实际验收证据');

for (const [title, section] of [
  ['复用审查', reuse],
  ['Official-first UI', officialUi],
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

const isNoUiChange = /无\s*UI\s*变更/.test(officialUi);
if (!isNoUiChange) {
  for (const field of ['复用层级', '上游来源', '安装命令', '业务扩展范围', '官方基准']) {
    if (!officialUi.includes(field)) {
      errors.push(`Official-first UI section missing required evidence field: ${field}`);
    }
  }
  for (const checkbox of ['未手写或自行改写', 'ui-component-manifest.json']) {
    if (!officialUi.includes(checkbox)) {
      errors.push(`Official-first UI section missing required confirmation: ${checkbox}`);
    }
  }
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

if (errors.length) {
  console.error('[pr-governance] Reuse audit is incomplete:');
  for (const error of errors) console.error('- ' + error);
  process.exit(1);
}

console.log('[pr-governance] PR reuse audit and acceptance evidence are present.');
