import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const STATE_FILE = path.join(ROOT_DIR, '.runtime', 'e2e-run.json');

async function seedEndpoint(port, pathname, label) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-dev-role': 'admin' },
    body: '{}',
  });
  if (!res.ok) {
    throw new Error(`[e2e] ${label}初始化失败 HTTP ${res.status}: ${await res.text()}`);
  }
}

/**
 * 记录本轮 Playwright 开始时间，global teardown 仅清理此后新增的测试数据，
 * 避免在已有本地业务数据的开发库上误删历史记录。
 */
export default async function globalSetup() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ startedAt: new Date().toISOString() }), 'utf8');

  const port = Number(process.env.PORT || 3100);

  // Sandbox 测试资产（示例模型/Skill）独立于业务演示预设，空白环境验收同样需要显式加载。
  await seedEndpoint(port, '/api/sandbox/demo-seed', 'Sandbox 示例模型/Skill ');

  // 零到一独立验收（空白环境）通过 E2E_SKIP_DEMO_SEED=1 跳过业务演示预设导入
  if (process.env.E2E_SKIP_DEMO_SEED === '1') return;

  // 业务演示预设不随服务启动自动写入，E2E 显式调用初始化入口导入（幂等）
  await seedEndpoint(port, '/api/applications/demo-seed', '演示预设');
}
