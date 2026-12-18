import fs from 'node:fs';
import path from 'node:path';
import { cleanupTestDataSince, formatCleanupSummary } from '../../scripts/cleanup-test-data.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const STATE_FILE = path.join(ROOT_DIR, '.runtime', 'e2e-run.json');

export default async function globalTeardown() {
  if (!fs.existsSync(STATE_FILE)) return;
  let startedAt;
  try {
    startedAt = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).startedAt;
  } catch (error) {
    fs.rmSync(STATE_FILE, { force: true });
    throw new Error(`无法读取 E2E 清理状态文件: ${String(error)}`, { cause: error });
  }
  try {
    const result = cleanupTestDataSince(startedAt);
    console.log(formatCleanupSummary('E2E teardown', result));
  } finally {
    fs.rmSync(STATE_FILE, { force: true });
  }
}
