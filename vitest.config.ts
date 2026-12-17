import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'packages/**/src/**/*.test.ts',
      'apps/frontend/src/**/*.test.ts',
      'apps/agent-test-service/src/**/*.test.ts',
      'apps/backend/src/**/*.test.ts',
    ],
  },
});
