#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const FRONTEND_ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(FRONTEND_ROOT, 'src');

/**
 * 逐文件、逐规则的临时豁免清单（每条必须说明具体原因与后续升级计划，严禁整目录豁免）。
 */
const ALLOWLIST = [];

const RULES = [
  {
    id: 'raw-table',
    regex: /<table\b/,
    hint: 'Use shadcn/ui <Table> + TanStack Table instead of raw <table>.',
  },
  {
    id: 'pseudo-div-table',
    regex: /role=["']table["']/,
    hint: 'Use semantic shadcn/ui <Table> (<table>) instead of div role="table".',
  },
  {
    id: 'raw-select',
    regex: /<select\b/,
    hint: 'Use shadcn/ui <Select> instead of raw <select>.',
  },
  {
    id: 'raw-checkbox',
    regex: /<input\b[^>]*type=["']checkbox["']/,
    hint: 'Use shadcn/ui <Checkbox> instead of raw <input type="checkbox">.',
  },
  {
    id: 'raw-range',
    regex: /<input\b[^>]*type=["']range["']/,
    hint: 'Use Radix/shadcn <Slider> instead of raw <input type="range">.',
  },
  {
    id: 'hardcoded-color',
    regex: /#[0-9a-fA-F]{3,8}\b|\brgba?\(/,
    hint: 'Use semantic CSS/Tailwind design tokens instead of hardcoded hex/rgb colors.',
  },
  {
    id: 'harsh-border',
    regex: /\bborder-black\b/,
    hint: 'Use semantic border-[var(--border)] token instead of border-black.',
  },
  {
    id: 'layout-calc-vh',
    regex: /\bh-\[calc\(100vh-/,
    hint: 'Use flex-1 / h-screen workspace layout instead of h-[calc(100vh-...)].',
  },
  {
    id: 'layout-min-h-640',
    regex: /\bmin-h-\[640px\]/,
    hint: 'Do not hardcode min-h-[640px]; use min-h-0 flex-1.',
  },
  {
    id: 'page-direct-eventsource',
    regex: /\bnew EventSource\(/,
    scope: 'pages',
    hint: 'Use shared useRunStream() hook instead of instantiating EventSource directly in pages.',
  },
  {
    id: 'page-custom-nav',
    regex: /<nav\b/,
    scope: 'pages',
    hint: 'Do not define custom <nav> inside pages; use AppShell / Sidebar navigation.',
  },
];

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'ui') continue;
      results.push(...walkFiles(full));
    } else if (/\.(tsx?|jsx?)$/.test(entry.name) && !/\.stories\.(tsx?|jsx?)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function isAllowlisted(relPath, ruleId) {
  return ALLOWLIST.some((a) => a.file === relPath && a.rule === ruleId);
}

const files = walkFiles(SRC_DIR);
const failures = [];

const componentsJsonPath = path.join(FRONTEND_ROOT, 'components.json');
if (!fs.existsSync(componentsJsonPath)) {
  failures.push({
    file: 'components.json',
    rule: 'missing-components-json',
    hint: 'apps/frontend/components.json is required for shadcn/ui Registry management.',
  });
}

for (const file of files) {
  const rel = path.relative(FRONTEND_ROOT, file);
  const content = fs.readFileSync(file, 'utf8');
  for (const rule of RULES) {
    if (rule.scope === 'pages' && !rel.startsWith(`src${path.sep}pages${path.sep}`)) {
      continue;
    }
    if (rule.regex.test(content) && !isAllowlisted(rel, rule.id)) {
      failures.push({ file: rel, rule: rule.id, hint: rule.hint });
    }
  }
}

// Verify every L3 composite component has at least one real consumer outside composite/
const compositeDir = path.join(SRC_DIR, 'components', 'composite');
if (fs.existsSync(compositeDir)) {
  const compositeFiles = fs
    .readdirSync(compositeDir)
    .filter((f) => f.endsWith('.tsx') && !f.endsWith('.stories.tsx'));

  const nonCompositeFiles = files.filter(
    (f) => !f.startsWith(compositeDir + path.sep),
  );
  const nonCompositeContents = nonCompositeFiles.map((f) => fs.readFileSync(f, 'utf8'));

  for (const compFile of compositeFiles) {
    const baseName = compFile.replace(/\.tsx$/, '');
    const imported = nonCompositeContents.some(
      (src) => src.includes(`/${baseName}.tsx`) || src.includes(`/${baseName}'`) || src.includes(`/${baseName}"`),
    );
    if (!imported) {
      failures.push({
        file: `src/components/composite/${compFile}`,
        rule: 'unused-composite',
        hint: 'Every L3 composite component must have at least one real business consumer.',
      });
    }
  }
}

if (failures.length > 0) {
  console.error(`\n[lint:design] 发现 ${failures.length} 项 UI 设计规范违规:\n`);
  for (const f of failures) {
    console.error(`  - [${f.rule}] ${f.file}: ${f.hint}`);
  }
  process.exit(1);
}

console.log(
  `[lint:design] 通过（扫描 ${files.length} 个前端文件，临时豁免 ${ALLOWLIST.length} 项已登记）`,
);
