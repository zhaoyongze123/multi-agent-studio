import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const STATE_FILE = path.join(ROOT_DIR, '.runtime', 'e2e-run.json');

/**
 * 记录本轮 Playwright 开始时间，global teardown 仅清理此后新增的测试数据，
 * 避免在已有本地业务数据的开发库上误删历史记录。
 */
export default async function globalSetup() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ startedAt: new Date().toISOString() }), 'utf8');
}
