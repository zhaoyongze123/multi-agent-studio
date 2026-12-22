#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const violations = [];

function walkTsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      files.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(full);
    }
  }
  return files;
}

function report(rule, file, detail) {
  violations.push({
    rule,
    file: path.relative(ROOT, file),
    detail,
  });
}

// 1. packages/* must stay pure isomorphic ESM (no node:*, DOM, React, NestJS, DBOS, pg)
const packageFiles = walkTsFiles(path.join(ROOT, 'packages'));
const forbiddenInPackages = [
  { pattern: /from\s+['"]node:/, reason: 'Isomorphic package must not import Node built-ins (node:*).' },
  { pattern: /\b(window|document)\b/, reason: 'Isomorphic package must not access browser DOM globals.' },
  { pattern: /from\s+['"](react|@nestjs\/|@dbos-inc\/|pg['"])/, reason: 'Isomorphic package must stay framework-agnostic.' },
];

for (const file of packageFiles) {
  if (file.endsWith('.test.ts')) continue;
  const content = fs.readFileSync(file, 'utf8');
  for (const check of forbiddenInPackages) {
    if (check.pattern.test(content)) {
      report('isomorphic-packages', file, check.reason);
    }
  }
}

// 2. Production apps (backend & frontend) must never import agent-test-service
for (const appDir of ['apps/backend/src', 'apps/frontend/src']) {
  for (const file of walkTsFiles(path.join(ROOT, appDir))) {
    const content = fs.readFileSync(file, 'utf8');
    if (/agent-test-service/.test(content)) {
      report('test-service-isolation', file, 'Production app must never import or couple to agent-test-service.');
    }
  }
}

// 3. Backend workflow runtime must stay generic (no customer batch IDs or test agent IDs hardcoded)
const runtimeFiles = walkTsFiles(path.join(ROOT, 'apps/backend/src/runtime'));
const forbiddenBusinessLiterals = [
  'BATCH-2026-001',
  'BATCH-MAX-LOOP',
  'data-calculation-agent',
  'maintenance-agent',
  'approval-agent',
];
for (const file of runtimeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const literal of forbiddenBusinessLiterals) {
    if (content.includes(literal)) {
      report('no-hardcoded-business-in-runtime', file, `Runtime interpreter must not hardcode "${literal}".`);
    }
  }
}

// 4. Frontend must not introduce competing UI/Canvas libraries
const frontendFiles = walkTsFiles(path.join(ROOT, 'apps/frontend/src'));
for (const file of frontendFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (/from\s+['"](antd|@douyinfe\/semi-ui|@flowgram\.ai\/)/.test(content)) {
    report('frontend-stack-baseline', file, 'Competing UI/Canvas library is forbidden by Technology Standards.');
  }
}

// 5. Backend must not bundle DBOS with webpack/esbuild
const backendPkgPath = path.join(ROOT, 'apps/backend/package.json');
const backendPkg = JSON.parse(fs.readFileSync(backendPkgPath, 'utf8'));
const buildScript = String(backendPkg.scripts?.build ?? '');
if (/\b(webpack|esbuild|vite)\b/.test(buildScript)) {
  report('dbos-no-bundler', backendPkgPath, 'DBOS backend build script must use tsc, never a bundler.');
}

// 6. Native Agent Runtime must not revert to prompt-concatenation skills
const nativeRuntimeFiles = walkTsFiles(path.join(ROOT, 'apps/backend/src/runtime/agent/native'));
for (const file of nativeRuntimeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes('composeAgentInstructionsWithSkills')) {
    report(
      'native-runtime-no-prompt-skills',
      file,
      'Native runtime must use SDK skills(), never composeAgentInstructionsWithSkills.',
    );
  }
}

// 7. Chat Runtime 装配与 Thread/Composer 布局必须唯一归属，禁止正式 Chat 与 Playground 各自重复装配
const runtimeAssemblyFile = 'apps/frontend/src/applications/chat/runtime/StudioRuntimeAssembly.tsx';
const studioThreadFile = 'apps/frontend/src/applications/chat/StudioThread.tsx';
for (const file of frontendFiles) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (/\.(test|stories)\.(ts|tsx)$/.test(rel)) continue;
  if (rel.startsWith('apps/frontend/src/components/ui/upstream/')) continue;
  const content = fs.readFileSync(file, 'utf8');
  if (rel !== runtimeAssemblyFile && /useExternalStoreRuntime\s*\(|AssistantRuntimeProvider/.test(content)) {
    report(
      'single-chat-runtime-assembly',
      file,
      `Chat Runtime 只能通过 ${runtimeAssemblyFile} 装配，禁止在业务入口重复创建 ExternalStoreRuntime 或 AssistantRuntimeProvider。`,
    );
  }
  if (rel !== studioThreadFile && /<ThreadPrimitive\.Root\b|<ComposerPrimitive\.Root\b/.test(content)) {
    report(
      'single-studio-thread',
      file,
      `Thread/Composer 布局只能由 ${studioThreadFile} 统一提供，禁止业务入口重复实现。`,
    );
  }
}

if (violations.length > 0) {
  console.error(`\n[lint:arch] 发现 ${violations.length} 项架构边界违规:\n`);
  for (const v of violations) {
    console.error(`  - [${v.rule}] ${v.file}: ${v.detail}`);
  }
  process.exit(1);
}

console.log(
  `[lint:arch] 通过（检查了 ${packageFiles.length} 个共享包文件, ${runtimeFiles.length} 个引擎文件, ${frontendFiles.length} 个前端文件）`,
);
