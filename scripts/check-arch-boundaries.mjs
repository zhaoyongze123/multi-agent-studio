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
const studioThreadFile = 'apps/frontend/src/applications/chat/upstream/StudioOfficialThread.tsx';
const forbiddenLegacyFiles = [
  'apps/frontend/src/applications/chat/StudioThread.tsx',
  'apps/frontend/src/lib/admin-router.tsx',
];
for (const legacyRel of forbiddenLegacyFiles) {
  if (fs.existsSync(path.join(ROOT, legacyRel))) {
    report(
      'no-legacy-compat-file',
      path.join(ROOT, legacyRel),
      `已淘汰的兼容层或自研容器 ${legacyRel} 不得继续存在。`,
    );
  }
}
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

// 8. 旧重复实现不得回归：统一消息投影/分片、Resizable 分栏与官方 Radix DropdownMenu
for (const file of frontendFiles) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (/\.(test|stories)\.(ts|tsx)$/.test(rel)) continue;
  const content = fs.readFileSync(file, 'utf8');
  if (/MessagePartRenderer/.test(content)) {
    report(
      'no-legacy-message-part-renderer',
      file,
      '已淘汰的 MessagePartRenderer 不得回归，统一使用 message-parts-projection + MessagePartBlocks + MessagePrimitive.Parts。',
    );
  }
}
const workspaceHookFile = path.join(
  ROOT,
  'apps/frontend/src/applications/chat/extensions/workspace/useRunWorkspace.ts',
);
if (/pointermove|startPanelResize/.test(fs.readFileSync(workspaceHookFile, 'utf8'))) {
  report(
    'no-manual-workspace-split-drag',
    workspaceHookFile,
    '工作区分栏必须复用 components/ui/resizable.tsx，禁止手写 pointermove/pointerup 拖拽。',
  );
}
const chatApplicationFile = path.join(ROOT, 'apps/frontend/src/applications/chat/ChatApplication.tsx');
if (!fs.readFileSync(chatApplicationFile, 'utf8').includes('ResizablePanelGroup')) {
  report(
    'workspace-split-uses-resizable',
    chatApplicationFile,
    'Chat 桌面工作区分栏必须使用 ResizablePanelGroup。',
  );
}
const dropdownMenuFile = path.join(ROOT, 'apps/frontend/src/components/ui/dropdown-menu.tsx');
const dropdownMenuContent = fs.readFileSync(dropdownMenuFile, 'utf8');
if (
  /PopoverPrimitive|@radix-ui\/react-popover/.test(dropdownMenuContent) ||
  !/DropdownMenuPrimitive/.test(dropdownMenuContent)
) {
  report(
    'official-dropdown-menu',
    dropdownMenuFile,
    'components/ui/dropdown-menu.tsx 必须基于官方 Radix DropdownMenu Primitive，不得用 Popover/普通 button 模拟。',
  );
}

// 9. 管理端应用壳与路由清单唯一归属 applications/admin（shadcn-admin 宿主 + TanStack Router），禁止回到 App.tsx / Header / AppSidebar 多处维护
const adminAppOwnerFiles = [
  'apps/frontend/src/applications/admin/router.tsx',
  'apps/frontend/src/applications/admin/upstream/components/layout/authenticated-layout.tsx',
  'apps/frontend/src/applications/admin/upstream/components/layout/app-sidebar.tsx',
  'apps/frontend/src/applications/admin/route-manifest.ts',
  'apps/frontend/src/applications/admin/navigation.ts',
];
for (const rel of adminAppOwnerFiles) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    report('admin-application-shell-owner', path.join(ROOT, rel), `管理端应用壳与路由清单必须由 ${rel} 提供。`);
  }
}
for (const legacy of [
  'apps/frontend/src/components/layout/AppShell.tsx',
  'apps/frontend/src/components/layout/AppSidebar.tsx',
  'apps/frontend/src/components/layout/Header.tsx',
  'apps/frontend/src/applications/admin/AdminApplication.tsx',
  'apps/frontend/src/applications/admin/layout/AppSidebar.tsx',
  'apps/frontend/src/applications/admin/layout/Header.tsx',
  'apps/frontend/src/applications/admin/routes/admin-route-elements.tsx',
]) {
  if (fs.existsSync(path.join(ROOT, legacy))) {
    report(
      'admin-application-shell-owner',
      path.join(ROOT, legacy),
      '管理端应用壳、侧栏与顶栏唯一归属 applications/admin/router.tsx + upstream/，禁止保留已被淘汰的旧壳层实现。',
    );
  }
}
const adminHostLayoutFile = path.join(
  ROOT,
  'apps/frontend/src/applications/admin/upstream/components/layout/authenticated-layout.tsx',
);
if (
  fs.existsSync(adminHostLayoutFile) &&
  !/from\s+['"]\.\.\/\.\.\/\.\.\/navigation['"]/.test(fs.readFileSync(adminHostLayoutFile, 'utf8'))
) {
  report(
    'admin-route-manifest-derived',
    adminHostLayoutFile,
    '顶栏面包屑必须从 applications/admin/navigation 派生，禁止硬编码路由标题映射。',
  );
}
const adminUpstreamSidebarFile = path.join(
  ROOT,
  'apps/frontend/src/applications/admin/upstream/components/layout/app-sidebar.tsx',
);
if (
  fs.existsSync(adminUpstreamSidebarFile) &&
  !/from\s+['"]\.\.\/\.\.\/\.\.\/navigation['"]/.test(fs.readFileSync(adminUpstreamSidebarFile, 'utf8'))
) {
  report(
    'admin-route-manifest-derived',
    adminUpstreamSidebarFile,
    '侧栏菜单必须从 applications/admin/navigation 派生，禁止硬编码导航分组。',
  );
}
const appEntryFile = path.join(ROOT, 'apps/frontend/src/App.tsx');
const appEntryContent = fs.readFileSync(appEntryFile, 'utf8');
if (
  /pages\/(ApplicationsPage|ModelsManagementPage|UsersPage|SettingsPage|AgentsPage)/.test(appEntryContent) ||
  /path="\/(applications|workflows|models|users|settings|sandbox)/.test(appEntryContent)
) {
  report(
    'admin-route-manifest-derived',
    appEntryFile,
    '管理端页面路由必须由 applications/admin/route-manifest 派生，禁止在 App.tsx 直接注册。',
  );
}

// 10. 标准资源管理页面模块化：UsersPage 归属 features/users，禁止回退为 pages/ 单文件实现
const legacyUsersPage = path.join(ROOT, 'apps/frontend/src/pages/UsersPage.tsx');
if (fs.existsSync(legacyUsersPage)) {
  report(
    'users-feature-module',
    legacyUsersPage,
    'UsersPage 已迁移至 features/users 标准资源管理模块，禁止在 pages/ 保留旧实现。',
  );
}
for (const rel of ['index.tsx', 'api.ts', 'queries.ts', 'schema.ts', 'adapters.ts']) {
  const abs = path.join(ROOT, 'apps/frontend/src/features/users', rel);
  if (!fs.existsSync(abs)) {
    report('users-feature-module', abs, `标准资源管理模块 features/users 缺少 ${rel}。`);
  }
}
const adminRouteManifestPath = path.join(ROOT, 'apps/frontend/src/applications/admin/route-manifest.ts');
if (
  fs.existsSync(adminRouteManifestPath) &&
  /@\/pages\/UsersPage/.test(fs.readFileSync(adminRouteManifestPath, 'utf8'))
) {
  report(
    'users-feature-module',
    adminRouteManifestPath,
    '用户管理路由必须指向 features/users 标准模块，禁止引用旧 pages/UsersPage。',
  );
}

// 11. 通用表格子系统唯一归属上游 shadcn-admin DataTable + useTableUrlState + DataTable.tsx 薄壳，禁止旧 blocks/data-table 回归
for (const requiredRel of [
  'apps/frontend/src/applications/admin/upstream/components/data-table/toolbar.tsx',
  'apps/frontend/src/applications/admin/upstream/components/data-table/pagination.tsx',
  'apps/frontend/src/applications/admin/upstream/components/data-table/column-header.tsx',
  'apps/frontend/src/applications/admin/upstream/components/data-table/faceted-filter.tsx',
  'apps/frontend/src/applications/admin/upstream/components/data-table/view-options.tsx',
  'apps/frontend/src/applications/admin/upstream/hooks/use-table-url-state.ts',
]) {
  if (!fs.existsSync(path.join(ROOT, requiredRel))) {
    report('single-datatable-engine', path.join(ROOT, requiredRel), `唯一上游 DataTable 子系统缺少 ${requiredRel}。`);
  }
}
if (fs.existsSync(path.join(ROOT, 'apps/frontend/src/components/blocks/data-table'))) {
  report(
    'single-datatable-engine',
    path.join(ROOT, 'apps/frontend/src/components/blocks/data-table'),
    '旧 components/blocks/data-table 已被上游 DataTable 子系统取代，禁止保留两套表格实现。',
  );
}
const dataTableOwnerFile = path.join(ROOT, 'apps/frontend/src/components/composite/DataTable.tsx');
if (fs.existsSync(dataTableOwnerFile)) {
  const content = fs.readFileSync(dataTableOwnerFile, 'utf8');
  if (!content.includes('useTableUrlState') || !content.includes('serverPagination')) {
    report(
      'datatable-url-and-server-state',
      dataTableOwnerFile,
      'DataTable 必须复用上游 useTableUrlState 并保留服务端分页模式。',
    );
  }
}
for (const file of frontendFiles) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (rel === 'apps/frontend/src/components/composite/DataTable.tsx') continue;
  if (/\.(test|stories)\.(ts|tsx)$/.test(rel)) continue;
  if (/useReactTable\s*\(/.test(fs.readFileSync(file, 'utf8'))) {
    report(
      'single-datatable-engine',
      file,
      '通用表格状态引擎唯一归属 components/composite/DataTable.tsx，页面只提供数据、Columns 与业务操作。',
    );
  }
}

// 12. 巨型页面已拆分为独立业务模块，禁止回退到 pages/ 或 features/sandbox 单文件实现
const modularizedPages = [
  ['apps/frontend/src/pages/ApplicationsPage.tsx', 'apps/frontend/src/features/applications', 'ApplicationsPage'],
  ['apps/frontend/src/pages/ModelsManagementPage.tsx', 'apps/frontend/src/features/models', 'ModelsManagementPage'],
  ['apps/frontend/src/pages/AgentsPage.tsx', 'apps/frontend/src/features/agents', 'AgentsPage'],
  ['apps/frontend/src/features/sandbox/SandboxAgentsPage.tsx', 'apps/frontend/src/features/sandbox/agents', 'SandboxAgentsPage'],
  ['apps/frontend/src/features/sandbox/SandboxSkillsPage.tsx', 'apps/frontend/src/features/sandbox/skills', 'SandboxSkillsPage'],
];
for (const [legacyRel, featureRel, name] of modularizedPages) {
  if (fs.existsSync(path.join(ROOT, legacyRel))) {
    report(
      'admin-feature-modules',
      path.join(ROOT, legacyRel),
      `${name} 已迁移至 ${featureRel} 独立业务模块，禁止保留旧单文件实现。`,
    );
  }
  for (const required of ['index.tsx', 'api.ts', 'queries.ts']) {
    const abs = path.join(ROOT, featureRel, required);
    if (!fs.existsSync(abs)) {
      report('admin-feature-modules', abs, `${featureRel} 缺少 ${required}，业务模块必须保持页面/接口/查询分层。`);
    }
  }
}
if (fs.existsSync(adminRouteManifestPath)) {
  const manifestContent = fs.readFileSync(adminRouteManifestPath, 'utf8');
  for (const legacyRef of [
    'pages/ApplicationsPage',
    'pages/ModelsManagementPage',
    'pages/AgentsPage',
    'features/sandbox/SandboxAgentsPage',
    'features/sandbox/SandboxModelsPage',
    'features/sandbox/SandboxSkillsPage',
  ]) {
    if (manifestContent.includes(legacyRef)) {
      report(
        'admin-feature-modules',
        adminRouteManifestPath,
        `route-manifest 不得再引用旧页面路径 ${legacyRef}。`,
      );
    }
  }
}

// 13. 资源管理统一入口（ADR 0013）：同一领域资源单一入口、资源管理分组、系统内置资产只读、系统设置仅展示真实运行信息
if (fs.existsSync(adminRouteManifestPath)) {
  const boundaryManifest = fs.readFileSync(adminRouteManifestPath, 'utf8');
  for (const requiredToken of [
    "path: '/agents'",
    "path: '/models'",
    "label: 'Agent 管理'",
    "label: '模型管理'",
    "group: '资源管理'",
  ]) {
    if (!boundaryManifest.includes(requiredToken)) {
      report(
        'provider-entry-boundary',
        adminRouteManifestPath,
        `资源管理统一入口必须声明 ${requiredToken}（Single Entry Point / Resource-centric Design，ADR 0013）。`,
      );
    }
  }
  for (const bannedToken of [
    "path: '/sandbox/agents'",
    "path: '/sandbox/models'",
    "group: 'Native Agent 管理'",
  ]) {
    if (boundaryManifest.includes(bannedToken)) {
      report(
        'provider-entry-boundary',
        adminRouteManifestPath,
        `禁止在导航清单保留重复入口 ${bannedToken}；同一领域资源仅保留统一管理入口（ADR 0013）。`,
      );
    }
  }
}
const settingsPageFile = path.join(ROOT, 'apps/frontend/src/pages/SettingsPage.tsx');
if (fs.existsSync(settingsPageFile)) {
  const settingsContent = fs.readFileSync(settingsPageFile, 'utf8');
  for (const banned of ['DBOS', '行锁', 'Tailwind CSS v4', 'shadcn-admin layout', 'AI Elements TaskProgressList']) {
    if (settingsContent.includes(banned)) {
      report(
        'settings-product-only',
        settingsPageFile,
        `系统设置页不得包含硬编码工程实现说明（${banned}），应展示真实配置、连接状态与运行信息。`,
      );
    }
  }
}
for (const rel of [
  'apps/frontend/src/features/models/components/ModelDetailSheet.tsx',
  'apps/frontend/src/features/sandbox/skills/components/SandboxSkillCard.tsx',
  'apps/frontend/src/features/sandbox/agents/components/AgentCard.tsx',
]) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs) || !fs.readFileSync(abs, 'utf8').includes('isSystemAsset')) {
    report('system-asset-readonly-ui', abs, '管理端系统内置资产必须展示系统内置标识并禁用编辑/删除操作。');
  }
}

// 14. 专业工作区统一布局：Studio / 执行中心 / Playground 归属 feature 模块并使用 WorkspaceLayout
// 流程测试已内聚至流程设计器（StudioTestConsole），不再保留独立流程测试台模块。
const workspaceModules = [
  ['apps/frontend/src/pages/StudioPage.tsx', 'apps/frontend/src/features/studio', 'StudioPage'],
  ['apps/frontend/src/pages/ExecutionsPage.tsx', 'apps/frontend/src/features/executions', 'ExecutionsPage'],
  ['apps/frontend/src/pages/LiveExecutionPage.tsx', 'apps/frontend/src/features/executions', 'LiveExecutionPage'],
  ['apps/frontend/src/pages/ReplayPage.tsx', 'apps/frontend/src/features/executions', 'ReplayPage'],
  ['apps/frontend/src/features/sandbox/SandboxPlaygroundPage.tsx', 'apps/frontend/src/features/sandbox/playground', 'SandboxPlaygroundPage'],
];
for (const [legacyRel, featureRel, name] of workspaceModules) {
  if (fs.existsSync(path.join(ROOT, legacyRel))) {
    report(
      'workspace-layout-modules',
      path.join(ROOT, legacyRel),
      `${name} 已迁移至 ${featureRel} 工作区业务模块，禁止保留旧单文件实现。`,
    );
  }
  const indexFile = path.join(ROOT, featureRel, 'index.tsx');
  if (!fs.existsSync(indexFile)) {
    report('workspace-layout-modules', indexFile, `${featureRel} 缺少 index.tsx 页面组装入口。`);
  }
}
for (const featureRel of [
  'apps/frontend/src/features/studio',
  'apps/frontend/src/features/executions',
  'apps/frontend/src/features/sandbox/playground',
]) {
  const dirFiles = frontendFiles.filter((file) =>
    path.relative(ROOT, file).split(path.sep).join('/').startsWith(`${featureRel}/`),
  );
  const usesWorkspaceLayout = dirFiles.some((file) =>
    fs.readFileSync(file, 'utf8').includes('WorkspaceLayout'),
  );
  if (!usesWorkspaceLayout) {
    report(
      'workspace-layout-modules',
      path.join(ROOT, featureRel),
      `${featureRel} 必须复用 components/layout/WorkspaceLayout，禁止自建工作区壳层。`,
    );
  }
}

// 15. 页面目录收敛：旧 pages/ 与 lib/route-loaders.ts 已删除，页面入口唯一归属 features/ 与 applications/chat
if (fs.existsSync(path.join(ROOT, 'apps/frontend/src/pages'))) {
  report(
    'no-legacy-pages-dir',
    path.join(ROOT, 'apps/frontend/src/pages'),
    'apps/frontend/src/pages 已收敛至 features/ 与 applications/chat，禁止重新建立页面目录。',
  );
}
if (fs.existsSync(path.join(ROOT, 'apps/frontend/src/lib/route-loaders.ts'))) {
  report(
    'no-legacy-pages-dir',
    path.join(ROOT, 'apps/frontend/src/lib/route-loaders.ts'),
    'Portal 路由加载器已归属 applications/chat/route-loaders.ts，禁止在 lib/ 保留旧实现。',
  );
}
for (const rel of [
  'apps/frontend/src/features/workflows/index.tsx',
  'apps/frontend/src/features/human-tasks/index.tsx',
  'apps/frontend/src/features/settings/index.tsx',
  'apps/frontend/src/features/dashboard/index.tsx',
  'apps/frontend/src/applications/chat/pages/AppsPortalPage.tsx',
  'apps/frontend/src/applications/chat/pages/AppChatPage.tsx',
  'apps/frontend/src/applications/chat/route-loaders.ts',
]) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    report('no-legacy-pages-dir', path.join(ROOT, rel), `页面收敛缺少必要文件 ${rel}。`);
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
