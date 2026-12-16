#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const FRONTEND_ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(FRONTEND_ROOT, 'src');

/**
 * 逐文件、逐规则的临时豁免清单（每条必须说明具体原因与后续升级计划，严禁整目录豁免）。
 */
const ALLOWLIST = [
  {
    file: 'src/App.tsx',
    rule: 'raw-select',
    reason: 'PoC 批次切换下拉框，后续统一迁移至 shadcn/ui <Select>',
  },
  {
    file: 'src/App.tsx',
    rule: 'raw-range',
    reason: 'Replay 时间轴滑块，后续统一迁移至 Radix/shadcn <Slider>',
  },
  {
    file: 'src/components/graph/WorkflowEdge.tsx',
    rule: 'hardcoded-color',
    reason: 'React Flow SVG stroke 动态色值，后续抽离为 CSS 变量',
  },
];

const RULES = [
  {
    id: 'raw-table',
    regex: /<table\b/,
    hint: 'Use shadcn/ui <Table> + TanStack Table instead of raw <table>.',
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
];

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'ui') continue;
      results.push(...walkFiles(full));
    } else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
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

for (const file of files) {
  const rel = path.relative(FRONTEND_ROOT, file);
  const content = fs.readFileSync(file, 'utf8');
  for (const rule of RULES) {
    if (rule.regex.test(content) && !isAllowlisted(rel, rule.id)) {
      failures.push({ file: rel, rule: rule.id, hint: rule.hint });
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
