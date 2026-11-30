import { defineConfig } from '@playwright/test';
export default defineConfig({
  globalTimeout: 120_000,
  timeout: 30_000,
  testDir: './tests',
  use: { baseURL: 'http://127.0.0.1:3002', channel: 'chrome' },
  webServer: { command: 'npm start -- --hostname 127.0.0.1 --port 3002', url: 'http://127.0.0.1:3002', reuseExistingServer: false },
});
