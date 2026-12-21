import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const cachedChromium = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.mjs',
  globalTeardown: './tests/e2e/global-teardown.mjs',
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL:
      process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.FRONTEND_PORT || 5175}`,
    headless: true,
    viewport: { width: 1440, height: 900 },
    launchOptions: fs.existsSync(cachedChromium) ? { executablePath: cachedChromium } : undefined,
  },
});
