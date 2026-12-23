#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const errors = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const sha256 = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex');

function parseJson(rel) {
  try {
    return JSON.parse(read(rel));
  } catch (error) {
    errors.push(`${rel}: invalid JSON (${String(error)})`);
    return null;
  }
}

const policyRel = 'docs/design-system/registry-policy.json';
if (!exists(policyRel)) {
  console.error(`[lint:ui] Missing ${policyRel}`);
  process.exit(1);
}
const policy = parseJson(policyRel);
const manifest = parseJson(policy?.componentSource?.manifest ?? 'docs/design-system/ui-component-manifest.json');
const componentsJson = parseJson(policy?.componentsJson?.path ?? 'apps/frontend/components.json');
const frontendPkg = parseJson('apps/frontend/package.json');
const rootPkg = parseJson('package.json');
const skillsLock = parseJson('.agents/skills-lock.json');
const assetRegistry = parseJson('docs/design-system/asset-registry.json');
const lockfile = exists('pnpm-lock.yaml') ? read('pnpm-lock.yaml') : '';

if (!policy || !manifest || !componentsJson || !frontendPkg || !rootPkg || !skillsLock || !assetRegistry) {
  console.error(errors.join('\n'));
  process.exit(1);
}

// 1. 官方 shadcn Skill 与固定 CLI 版本
const skill = policy.officialSkill ?? {};
for (const key of ['path', 'upstream', 'revision', 'cliPackage', 'cliVersion']) {
  if (!skill[key]) errors.push(`registry-policy.json officialSkill missing "${key}"`);
}
for (const rel of [
  `${skill.path}/SKILL.md`,
  `${skill.path}/SOURCE.md`,
  `${skill.path}/cli.md`,
  `${skill.path}/rules/styling.md`,
  `${skill.path}/rules/forms.md`,
  `${skill.path}/rules/composition.md`,
  `${skill.path}/rules/icons.md`,
]) {
  if (!exists(rel)) errors.push(`Official shadcn skill file missing: ${rel}`);
}
const lockedSkill = (skillsLock.skills ?? []).find((item) => item.name === 'shadcn');
if (!lockedSkill) {
  errors.push('.agents/skills-lock.json must lock the official "shadcn" skill');
} else {
  if (lockedSkill.sourceType !== 'official-upstream') {
    errors.push('Official shadcn skill must have sourceType "official-upstream"');
  }
  if (lockedSkill.revision !== skill.revision) {
    errors.push(`shadcn skill revision mismatch: policy ${skill.revision}, lock ${lockedSkill.revision}`);
  }
  const skillMd = `${lockedSkill.localPath}/SKILL.md`;
  if (exists(skillMd) && sha256(skillMd) !== lockedSkill.sha256) {
    errors.push(`Official shadcn skill SKILL.md sha256 mismatch: ${skillMd}`);
  }
}
const cliVersion = String(skill.cliVersion ?? '');
const declaredCli =
  frontendPkg.devDependencies?.[skill.cliPackage] ?? frontendPkg.dependencies?.[skill.cliPackage];
if (declaredCli !== cliVersion) {
  errors.push(
    `apps/frontend/package.json must pin ${skill.cliPackage}@${cliVersion} (found ${declaredCli ?? 'none'})`,
  );
}
if (!new RegExp(`^\\s+'?${skill.cliPackage}@${cliVersion.replace(/\./g, '\\.')}'?:`, 'm').test(lockfile)) {
  errors.push(`pnpm-lock.yaml does not lock ${skill.cliPackage}@${cliVersion}`);
}
for (const script of ['ui:info', 'ui:docs', 'ui:add', 'ui:search', 'ui:view', 'ui:diff']) {
  if (!frontendPkg.scripts?.[script]) {
    errors.push(`apps/frontend/package.json must expose official CLI script "${script}"`);
  }
}
if (!rootPkg.scripts?.['lint:ui']) errors.push('package.json must expose "lint:ui"');
if (!String(rootPkg.scripts?.['check:all'] ?? '').includes('pnpm lint:ui')) {
  errors.push('package.json check:all must run pnpm lint:ui');
}

// 2. 统一 components.json
const expectedConfig = policy.componentsJson ?? {};
if (componentsJson.style !== expectedConfig.style) {
  errors.push(`components.json style must be "${expectedConfig.style}"`);
}
if (componentsJson.rsc !== expectedConfig.rsc) errors.push(`components.json rsc must be ${expectedConfig.rsc}`);
if (componentsJson.tsx !== expectedConfig.tsx) errors.push(`components.json tsx must be ${expectedConfig.tsx}`);
if (componentsJson.tailwind?.css !== expectedConfig.tailwindCss) {
  errors.push(`components.json tailwind.css must be "${expectedConfig.tailwindCss}"`);
}
if (componentsJson.tailwind?.baseColor !== expectedConfig.baseColor) {
  errors.push(`components.json tailwind.baseColor must be "${expectedConfig.baseColor}"`);
}
if (componentsJson.tailwind?.cssVariables !== expectedConfig.cssVariables) {
  errors.push(`components.json tailwind.cssVariables must be ${expectedConfig.cssVariables}`);
}
if (componentsJson.iconLibrary !== expectedConfig.iconLibrary) {
  errors.push(`components.json iconLibrary must be "${expectedConfig.iconLibrary}"`);
}
for (const [alias, expected] of Object.entries(expectedConfig.aliases ?? {})) {
  if (componentsJson.aliases?.[alias] !== expected) {
    errors.push(`components.json aliases.${alias} must be "${expected}"`);
  }
}
if (!exists('apps/frontend/src/index.css')) errors.push('components.json tailwind css file missing: apps/frontend/src/index.css');
if (!exists('apps/frontend/src/lib/utils.ts')) errors.push('components.json utils target missing: apps/frontend/src/lib/utils.ts');

// 3. Registry 白名单
const registryIds = new Set();
const allowedRegistries = policy.allowedRegistries ?? [];
if (!Array.isArray(allowedRegistries) || allowedRegistries.length === 0) {
  errors.push('registry-policy.json must declare a non-empty allowedRegistries whitelist');
}
for (const registry of allowedRegistries) {
  for (const key of ['id', 'upstream', 'url', 'license']) {
    if (!registry[key]) errors.push(`allowedRegistries entry missing "${key}"`);
  }
  if (registryIds.has(registry.id)) errors.push(`Duplicate registry id in whitelist: ${registry.id}`);
  registryIds.add(registry.id);
}
const assetIds = new Set((assetRegistry.assets ?? []).map((asset) => asset.id));
for (const registry of allowedRegistries) {
  if (!registry.assetId || !assetIds.has(registry.assetId)) {
    errors.push(`allowed registry "${registry.id}" must reference a registered assetId in asset-registry.json`);
  }
}

// 4. 依赖治理：禁止重叠 UI 框架，新增 UI 依赖必须进入白名单
const allowedUiDeps = new Set(policy.allowedUiDependencies ?? []);
const blockedUiPackages = new Set(policy.blockedUiPackages ?? []);
const uiDependencyPatterns = [
  /^@radix-ui\//,
  /^radix-ui$/,
  /^@assistant-ui\//,
  /^@base-ui/,
  /^@ariakit\//,
  /^@headlessui\//,
  /^@mui\//,
  /^antd$/,
  /^@chakra-ui\//,
  /^@mantine\//,
  /^@nextui-org\//,
  /^@heroui\//,
  /^@blueprintjs\//,
  /^primereact$/,
  /^daisyui$/,
  /^bootstrap$/,
  /^react-bootstrap$/,
  /^lucide-react$/,
  /^@tabler\/icons-react$/,
  /^@heroicons\//,
  /^recharts$/,
  /^chart\.js$/,
  /^react-chartjs-2$/,
  /^cmdk$/,
  /^vaul$/,
  /^sonner$/,
  /^motion$/,
  /^framer-motion$/,
  /^tw-shimmer$/,
  /^react-resizable-panels$/,
  /^react-resizable$/,
  /^class-variance-authority$/,
  /^tailwind-merge$/,
  /^clsx$/,
  /^cn$/,
  /^@dnd-kit\//,
  /^@floating-ui\//,
  /^@tanstack\/react-table$/,
  /^shadcn$/,
  /^storybook$/,
  /^@storybook\/react-vite$/,
  /^tailwindcss$/,
  /^@tailwindcss\/vite$/,
];
const allDeps = {
  ...(frontendPkg.dependencies ?? {}),
  ...(frontendPkg.devDependencies ?? {}),
};
for (const dep of Object.keys(allDeps)) {
  if (blockedUiPackages.has(dep)) {
    errors.push(`Blocked overlapping UI dependency detected: ${dep}`);
    continue;
  }
  if (uiDependencyPatterns.some((pattern) => pattern.test(dep)) && !allowedUiDeps.has(dep)) {
    errors.push(
      `UI dependency "${dep}" is not in registry-policy.json allowedUiDependencies; document reuse level and add it explicitly before installing.`,
    );
  }
}

// 5. 上游组件来源清单与源码完整性（components/ui/*.tsx 全部登记并哈希校验）
const sourceCfg = policy.componentSource ?? {};
const uiDirRel = sourceCfg.uiDir ?? 'apps/frontend/src/components/ui';
const uiDirAbs = path.join(root, uiDirRel);
const actualUiFiles = fs.existsSync(uiDirAbs)
  ? fs
      .readdirSync(uiDirAbs, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.endsWith('.stories.tsx'))
      .map((entry) => `${uiDirRel}/${entry.name}`)
      .sort()
  : [];
const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
if (!entries.length) errors.push('ui-component-manifest.json must contain a non-empty entries array');
if (manifest.cliPackage !== skill.cliPackage || manifest.cliVersion !== cliVersion) {
  errors.push(`ui-component-manifest.json cli pin must match policy (${skill.cliPackage}@${cliVersion})`);
}
const manifestByPath = new Map();
for (const entry of entries) {
  for (const key of ['path', 'registry', 'registryItem', 'strategy', 'upstream', 'revision', 'sha256']) {
    if (!entry[key]) errors.push(`ui-component-manifest.json entry missing "${key}": ${entry.path ?? '<unknown>'}`);
  }
  if (manifestByPath.has(entry.path)) errors.push(`Duplicate manifest entry: ${entry.path}`);
  manifestByPath.set(entry.path, entry);
  if (!registryIds.has(entry.registry)) {
    errors.push(`Component ${entry.path} uses unapproved registry "${entry.registry}"`);
  }
  if (!entry.registryItem?.startsWith(`${entry.registry}/`)) {
    errors.push(`Component ${entry.path} registryItem "${entry.registryItem}" must start with "${entry.registry}/"`);
  }
  if (!exists(entry.path)) {
    errors.push(`Manifest component missing on disk: ${entry.path}`);
    continue;
  }
  const actualHash = sha256(entry.path);
  if (actualHash !== entry.sha256) {
    errors.push(
      `UI component modified without manifest approval: ${entry.path} (expected ${entry.sha256.slice(0, 12)}..., got ${actualHash.slice(0, 12)}...)`,
    );
  }
  if (entry.strategy === 'official-cli') {
    if (entry.revision !== cliVersion) {
      errors.push(`Official CLI component ${entry.path} must pin revision ${cliVersion}, got ${entry.revision}`);
    }
    if ((entry.allowedDeviations ?? []).length > 0) {
      errors.push(`Official CLI component ${entry.path} must not declare allowedDeviations`);
    }
  } else if (entry.strategy === 'approved-extension') {
    if (!entry.extensionReason) errors.push(`Approved extension ${entry.path} must document extensionReason`);
    if (!entry.exitCondition) errors.push(`Approved extension ${entry.path} must document exitCondition`);
    if (!Array.isArray(entry.allowedDeviations) || entry.allowedDeviations.length === 0) {
      errors.push(`Approved extension ${entry.path} must document allowedDeviations`);
    }
  } else {
    errors.push(`Component ${entry.path} has unsupported strategy "${entry.strategy}"`);
  }
}
for (const file of actualUiFiles) {
  if (!manifestByPath.has(file)) {
    errors.push(`Unregistered UI component (must be added via official shadcn CLI and manifest): ${file}`);
  }
}
const approvedExtensions = entries.filter((entry) => entry.strategy === 'approved-extension');
if (approvedExtensions.length > (sourceCfg.maxApprovedExtensions ?? 5)) {
  errors.push(
    `Approved extensions exceed maxApprovedExtensions (${approvedExtensions.length} > ${sourceCfg.maxApprovedExtensions ?? 5}); restore upstream implementation or obtain governance approval.`,
  );
}

// 6. 受保护上游源码必须全部登记在 asset-registry.json
const protectedPaths = new Set((assetRegistry.protectedUpstreamFiles ?? []).map((item) => item.path));
const upstreamDirRel = sourceCfg.upstreamDir ?? 'apps/frontend/src/components/ui/upstream';
const upstreamDirAbs = path.join(root, upstreamDirRel);
if (fs.existsSync(upstreamDirAbs)) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name) || /\.stories\.|\.test\./.test(entry.name)) continue;
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (!protectedPaths.has(rel)) {
        errors.push(`Protected upstream component not registered in asset-registry.json: ${rel}`);
      }
    }
  };
  walk(upstreamDirAbs);
}

// 7. 重复通用 UI / 自研通用交互检测（业务目录禁止重写官方基础控件）
const scanRoots = [
  'apps/frontend/src/features',
  'apps/frontend/src/pages',
  'apps/frontend/src/applications',
  'apps/frontend/src/components/blocks',
  'apps/frontend/src/components/layout',
];
const genericComponentName =
  /^\s*export\s+(?:default\s+)?(?:function|const|class)\s+(Button|Dialog|Sheet|Drawer|Popover|Tooltip|Tabs|Accordion|Select|DropdownMenu|CommandDialog|EmptyState)\b/m;
const customGenericMarkup = [
  { regex: /<dialog\b/, hint: 'Use official shadcn Dialog instead of raw <dialog>.' },
  { regex: /role=["'](?:dialog|alertdialog|menu|listbox|tablist|combobox)["']/, hint: 'Use official shadcn/Radix primitives instead of hand-written ARIA widgets.' },
  { regex: /\bcreatePortal\s*\(/, hint: 'Use official shadcn Dialog/Sheet/Popover portals instead of custom createPortal overlays.' },
];
function walkSource(dir) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  const results = [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      results.push(...walkSource(path.join(dir, entry.name)));
    } else if (/\.(tsx?|jsx?)$/.test(entry.name) && !/\.stories\.|\.test\./.test(entry.name)) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results;
}
for (const dir of scanRoots) {
  for (const rel of walkSource(dir)) {
    const src = read(rel);
    if (genericComponentName.test(src)) {
      errors.push(`Generic UI component reimplementation in business code: ${rel}`);
    }
    for (const rule of customGenericMarkup) {
      if (rule.regex.test(src)) {
        errors.push(`Duplicate/self-built generic UI markup in ${rel}: ${rule.hint}`);
      }
    }
  }
}

// 8. 存量审计债务必须显式登记并给出退出条件
for (const debt of policy.legacyAuditDebt ?? []) {
  for (const key of ['path', 'rule', 'replacement', 'reason', 'exitCondition']) {
    if (!debt[key]) errors.push(`legacyAuditDebt entry missing "${key}"`);
  }
  if (debt.path && !exists(debt.path)) {
    errors.push(`legacyAuditDebt path no longer exists; remove the debt entry: ${debt.path}`);
  }
}

if (errors.length) {
  console.error(`\n[lint:ui] 发现 ${errors.length} 项 Official-first UI 治理违规:\n`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  `[lint:ui] 通过（官方 shadcn@${cliVersion}、Skill 锁定、Registry 白名单 ${registryIds.size} 项、` +
    `UI 依赖 ${Object.keys(allDeps).length} 项、组件清单 ${entries.length} 项、合法扩展 ${approvedExtensions.length} 项、` +
    `上游保护 ${protectedPaths.size} 项）`,
);
