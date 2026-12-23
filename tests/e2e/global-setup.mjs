import fs from 'node:fs';
import path from 'node:path';
import { seedE2eFixtures } from '../fixtures/seed-e2e-fixtures.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const STATE_FILE = path.join(ROOT_DIR, '.runtime', 'e2e-run.json');

/**
 * 记录本轮 Playwright 开始时间，global teardown 仅清理此后新增的测试数据，
 * 避免在已有本地业务数据的开发库上误删历史记录。
 */
export default async function globalSetup() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ startedAt: new Date().toISOString() }), 'utf8');

  const port = Number(process.env.PORT || 3100);
  const baseUrl = process.env.STUDIO_API_BASE_URL || `http://127.0.0.1:${port}`;

  // 所有 E2E 资产均通过正式管理 API 创建：测试模型 / Skill / 真实 MCP Connector 与业务预设 Fixture。
  // 零到一独立验收（空白环境）通过 E2E_SKIP_DEMO_SEED=1 跳过业务预设，仅保留测试模型/Skill/Connector。
  const skipBusinessPresets = process.env.E2E_SKIP_DEMO_SEED === '1';
  await seedE2eFixtures(baseUrl, {
    skipBusinessPresets,
    testServiceUrl:
      process.env.A2A_TEST_SERVICE_URL ||
      `http://127.0.0.1:${process.env.A2A_TEST_SERVICE_PORT || 4100}`,
  });
  // 非空白环境：预热 Agent 目录，使隔离测试服务 Agent 在执行前一次性写入注册表，
  // 避免并行用例首次访问 /api/agents 时导致 Dashboard 聚合指标在断言期间变化。
  if (!skipBusinessPresets) {
    const res = await fetch(`${baseUrl}/api/agents`, {
      headers: { 'x-dev-role': 'admin' },
    });
    if (!res.ok) {
      throw new Error(`[E2E setup] 预热 Agent 目录失败 HTTP ${res.status}`);
    }
  }
}
