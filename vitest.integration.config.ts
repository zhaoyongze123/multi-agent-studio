import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    // 集成测试固定使用 Sandbox Provider 并开启 A2A 测试发现，避免默认落入 Workbench Provider 造成环境装配漂移
    env: { AGENT_PROVIDER: 'sandbox', ENABLE_A2A_TEST_DISCOVERY: 'true' },
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 30_000,
  },
});
