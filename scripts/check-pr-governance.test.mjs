import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('./check-pr-governance.mjs', import.meta.url));
const baseBody = [
  '## 复用审查', '| 能力 | 层级 | 已有 | 上游 | 选择 | 证据 |',
  '|---|---|---|---|---|---|', '| UI | L2 | path | registry | reuse | log |',
  '## 自研例外', '- 结论：无', '## 实际验收证据', '| 检查 | 结果 |', '|---|---|',
  '| 单测 | 实际结果 |', '数据真实性：无业务数据变更',
].join('\n');
const cli = 'pnpm dlx shadcn@4.24.1';
const evidence = [
  '## 前端流程证据',
  '- Skill 与上下文：官方 Skill；' + cli + ' info --json',
  '- 上游检索与选择：' + cli + ' search @shadcn -q button；' + cli + ' view button；' + cli + ' docs button',
  '- CLI 安装与差异：' + cli + ' add button --dry-run；' + cli + ' add button --diff；' + cli + ' add button',
  '- 业务接入与淘汰：官方 Button 真实入口',
  '- 浏览器验收：三视口记录',
].join('\n');
const primitive = 'apps/frontend/src/components/ui/button.tsx';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-governance-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const write = (file, content) => {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  };
  git('init', '-q');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  write('README.md', 'base');
  write('.agents/skills-lock.json', JSON.stringify({ skills: [{ name: 'shadcn', compatibleWith: ['shadcn@4.24.1'] }] }));
  write('docs/design-system/asset-registry.json', JSON.stringify({ protectedUpstreamFiles: [] }));
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  return {
    write,
    run(body) {
      git('add', '.');
      git('commit', '-qm', 'change');
      const head = git('rev-parse', 'HEAD');
      const event = path.join(dir, 'event.json');
      fs.writeFileSync(event, JSON.stringify({ pull_request: { body, base: { sha: base }, head: { sha: head } } }));
      return spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: event } });
    },
  };
}

test('non-frontend change keeps existing PR requirements', (t) => {
  const f = fixture(t);
  f.write('README.md', 'docs');
  assert.equal(f.run(baseBody).status, 0);
});

test('actual frontend diff requires frontend evidence', (t) => {
  const f = fixture(t);
  f.write('apps/frontend/src/features/test/Page.tsx', 'export const Page = () => null;');
  const result = f.run(baseBody);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /前端流程证据 missing/);
});

test('existing UI usage needs pinned context but not reinstall', (t) => {
  const f = fixture(t);
  f.write('apps/frontend/src/features/test/Page.tsx', 'export const Page = () => null;');
  assert.equal(f.run(baseBody + '\n' + evidence.replace(/- CLI 安装与差异：.*/, '- CLI 安装与差异：N/A 已复用现有 Button')).status, 0);
});

test('unpinned info is rejected for UI change', (t) => {
  const f = fixture(t);
  f.write('apps/frontend/src/features/test/Page.tsx', 'export const Page = () => null;');
  const result = f.run(baseBody + '\n' + evidence.replace(cli + ' info', 'pnpm dlx shadcn@latest info'));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /pinned CLI context/);
});

test('unregistered base UI source is rejected', (t) => {
  const f = fixture(t);
  f.write(primitive, 'export const Button = () => null;');
  const result = f.run(baseBody + '\n' + evidence);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /must be registered/);
});

function register(f, hash) {
  f.write('docs/design-system/asset-registry.json', JSON.stringify({
    protectedUpstreamFiles: [{ path: primitive, assetId: 'shadcn-ui-primitives',
      upstreamUrl: 'https://ui.shadcn.com', license: 'MIT', sha256: hash,
      registryItem: 'button', sourceSnapshot: 'fixture only', installCommand: cli + ' add button' }],
  }));
}

test('registered source with correct hash and CLI evidence passes', (t) => {
  const f = fixture(t);
  const source = 'export const Button = () => null;';
  f.write(primitive, source);
  register(f, crypto.createHash('sha256').update(source).digest('hex'));
  assert.equal(f.run(baseBody + '\n' + evidence).status, 0);
});

test('hash mismatch is rejected', (t) => {
  const f = fixture(t);
  f.write(primitive, 'different');
  register(f, '0'.repeat(64));
  const result = f.run(baseBody + '\n' + evidence);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /hash mismatch/);
});

test('missing dry-run or diff is rejected for base UI source', (t) => {
  const f = fixture(t);
  const source = 'fixture';
  f.write(primitive, source);
  register(f, crypto.createHash('sha256').update(source).digest('hex'));
  const result = f.run(baseBody + '\n' + evidence.replace(cli + ' add button --dry-run；', ''));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /discovery, dry-run, diff/);
});
