import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // 与 apps/frontend/vite.config.ts 的 @ 别名保持一致，供前端单测解析业务模块
    alias: {
      '@': path.resolve(import.meta.dirname, 'apps/frontend/src'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'packages/**/src/**/*.test.ts',
      'apps/frontend/src/**/*.test.ts',
      'apps/agent-test-service/src/**/*.test.ts',
      'apps/backend/src/**/*.test.ts',
      'tests/unit/**/*.test.ts',
    ],
  },
});
