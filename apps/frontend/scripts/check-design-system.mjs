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
    id: 'streamdown-internal-override',
    regex: /\[&_(?:table|thead|tbody|tfoot|tr|th|td|pre|code|blockquote|ul|ol|li|h[1-6]|p)\b/,
    scope: 'streamdown',
    hint: 'Do not override Streamdown/Markdown internal elements with descendant selectors; use official theme tokens and Tailwind @source scanning.',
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
    if (rule.scope === 'streamdown' && !/from\s+['"]streamdown(?:\/core)?['"]/.test(content)) {
      continue;
    }
    if (rule.regex.test(content) && !isAllowlisted(rel, rule.id)) {
      failures.push({ file: rel, rule: rule.id, hint: rule.hint });
    }
  }
}

// Chat Workspace 严格表面归属与 Minimal Chrome 静态门禁（docs/DESIGN.md）
const CHAT_UX_CHECKS = [
  {
    file: 'src/components/ui/upstream/assistant-ui/elements/thread.aui.tsx',
    rule: 'chat-no-duplicate-topology',
    test: (src) => /执行拓扑|查看拓扑|查看执行拓扑/.test(src),
    hint: '官方 Thread 不应包含业务拓扑入口；通过领域插槽与 Run 级工作区联动。',
  },
  {
    file: 'src/components/ui/upstream/assistant-ui/elements/thread.aui.tsx',
    rule: 'chat-no-chrome-noise',
    test: (src) => /Enter\s*发送|Shift\+Enter/.test(src),
    hint: '禁止在通用输入区常驻教程式快捷键文案。',
  },
  {
    file: 'src/applications/chat/extensions/message/StudioAssistantMessage.tsx',
    rule: 'chat-no-duplicate-topology',
    test: (src) => /执行拓扑|查看拓扑|查看执行拓扑/.test(src),
    hint: '执行拓扑入口仅归属 AgentReportCard 与 RunRecordsPanel，禁止在 StudioAssistantMessage 重复挂载。',
  },
  {
    file: 'src/features/conversation/extensions/ComposerModelExtra.tsx',
    rule: 'chat-no-duplicate-topology',
    test: (src) => /执行拓扑|查看拓扑|查看执行拓扑/.test(src),
    hint: '执行拓扑入口仅归属 AgentReportCard 与 RunRecordsPanel，禁止在 ComposerExtra 重复挂载。',
  },
  {
    file: 'src/features/conversation/activity/BusinessResultCard.tsx',
    rule: 'chat-no-duplicate-topology',
    test: (src) => /执行拓扑|查看拓扑|查看执行拓扑/.test(src),
    hint: '执行拓扑入口仅归属 AgentReportCard 与 RunRecordsPanel，禁止在 BusinessResultCard 重复挂载。',
  },
  {
    file: 'src/applications/chat/ChatApplication.tsx',
    rule: 'chat-no-fixed-followups-above-composer',
    test: (src) => /<SuggestedFollowups\b/.test(src),
    hint: '推荐追问必须紧跟最新一条有效助手消息（StudioAssistantMessage），禁止固定贴在输入框上方。',
  },
  {
    file: 'src/features/conversation/extensions/ComposerModelExtra.tsx',
    rule: 'chat-no-chrome-noise',
    test: (src) => /Enter\s*发送|Shift\+Enter/.test(src),
    hint: '遵循 Minimal Chrome 铁律：禁止在输入框常驻教程式快捷键文案（Enter 发送 / Shift+Enter）。',
  },
  {
    file: 'src/applications/chat/extensions/message/StudioAssistantMessage.tsx',
    rule: 'chat-no-chrome-noise',
    test: (src) => /异步结果汇报/.test(src),
    hint: '遵循 Business-First Presentation：禁止向终端用户渲染内部技术徽标「异步结果汇报」。',
  },
  {
    file: 'src/components/workflow/ArtifactViewer.tsx',
    rule: 'chat-no-duplicate-file-header',
    test: (src) => /<FilePreviewRenderer\b/.test(src) && !/hideHeader/.test(src),
    hint: 'ArtifactViewer 嵌入 FilePreviewRenderer 时必须传入 hideHeader，避免重复渲染文件标题栏。',
  },
  {
    file: 'src/features/conversation/TabbedSideWorkspace.tsx',
    rule: 'chat-no-duplicate-file-header',
    test: (src) => /<FilePreviewRenderer\b/.test(src) && !/hideHeader/.test(src),
    hint: 'TabbedSideWorkspace 嵌入 FilePreviewRenderer 时必须传入 hideHeader，避免重复渲染文件标题栏。',
  },
];

for (const check of CHAT_UX_CHECKS) {
  const full = path.join(FRONTEND_ROOT, check.file);
  if (!fs.existsSync(full)) continue;
  const src = fs.readFileSync(full, 'utf8');
  if (check.test(src) && !isAllowlisted(check.file, check.rule)) {
    failures.push({ file: check.file, rule: check.rule, hint: check.hint });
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

// 校验资产登记表中声明的 Tailwind CSS 4 上游样式扫描（@source）与真实构建产物
let integrationCount = 0;
const registryPath = path.resolve(FRONTEND_ROOT, '../../docs/design-system/asset-registry.json');
const indexCssPath = path.join(SRC_DIR, 'index.css');
if (fs.existsSync(registryPath) && fs.existsSync(indexCssPath)) {
  try {
    const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
    const indexCss = fs.readFileSync(indexCssPath, 'utf8');
    const distAssetsDir = path.join(FRONTEND_ROOT, 'dist', 'assets');
    const builtCss = fs.existsSync(distAssetsDir)
      ? fs
          .readdirSync(distAssetsDir)
          .filter((f) => f.endsWith('.css'))
          .map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8'))
          .join('\n')
      : '';
    for (const asset of registry.assets ?? []) {
      const integration = asset.tailwindIntegration;
      if (!integration) continue;
      integrationCount += 1;
      const { sourceGlob, requiredUtilityClasses = [] } = integration;
      const escapedGlob = String(sourceGlob).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const hasSourceRule = new RegExp(`@source\\s+["']${escapedGlob}["']`).test(indexCss);
      if (!hasSourceRule) {
        failures.push({
          file: 'src/index.css',
          rule: 'missing-tailwind-source',
          hint: `Add @source "${sourceGlob}" for asset ${asset.id}.`,
        });
        continue;
      }
      const sourceDir = path.resolve(path.dirname(indexCssPath), path.dirname(sourceGlob));
      const scannedFiles = fs.existsSync(sourceDir)
        ? fs.readdirSync(sourceDir).filter((f) => f.endsWith('.js'))
        : [];
      if (scannedFiles.length === 0) {
        failures.push({
          file: 'src/index.css',
          rule: 'invalid-tailwind-source',
          hint: `@source "${sourceGlob}" for ${asset.id} does not resolve to any JS file (${sourceDir}).`,
        });
        continue;
      }
      if (builtCss) {
        const missingClasses = requiredUtilityClasses.filter((cls) => {
          const selector = '.' + cls.replace(/([^a-zA-Z0-9_-])/g, '\\$&');
          return !builtCss.includes(selector);
        });
        if (missingClasses.length > 0) {
          failures.push({
            file: 'dist/assets/*.css',
            rule: 'missing-tailwind-utilities',
            hint: `Built CSS missing ${asset.id} classes: ${missingClasses.join(', ')}. Run pnpm build after fixing @source.`,
          });
        }
      }
    }
    if (integrationCount > 0 && !builtCss) {
      console.warn(
        '[lint:design] 未发现 apps/frontend/dist/assets/*.css，已跳过构建产物工具类校验；请先运行 pnpm build。',
      );
    }
  } catch (err) {
    failures.push({
      file: 'docs/design-system/asset-registry.json',
      rule: 'invalid-tailwind-integration',
      hint: `Failed to verify Tailwind integration: ${String(err)}`,
    });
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
  `[lint:design] 通过（扫描 ${files.length} 个前端文件，临时豁免 ${ALLOWLIST.length} 项已登记，上游 Tailwind 样式集成 ${integrationCount} 项）`,
);
