import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
export const testPort = 3101;
export const demoEmail = 'admin@belajarnyok.test';
export const demoPassword = 'local-test-admin-9281';
const origin = 'http://localhost:' + testPort;
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: origin,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    launchOptions: process.env.BELAJARNYOK_CHROMIUM
      ? { executablePath: process.env.BELAJARNYOK_CHROMIUM }
      : undefined,
  },
  webServer: {
    command: 'npm run preview',
    url: origin + '/api/config',
    timeout: 45000,
    reuseExistingServer: false,
    env: {
      PORT: String(testPort),
      BELAJARNYOK_ORIGIN: origin,
      BELAJARNYOK_DEMO_ADMIN_EMAIL: demoEmail,
      BELAJARNYOK_DEMO_ADMIN_PASSWORD: demoPassword,
      BELAJARNYOK_DATA: '/tmp/bny-playwright-' + randomUUID(),
    },
  },
});
