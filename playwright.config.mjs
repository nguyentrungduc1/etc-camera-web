import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './test/e2e',
  timeout: 45000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/browser-results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4199/etc-camera-web/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'allow',
  },
  projects: [
    { name: 'webkit-iphone-layout', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
    { name: 'chromium-android-layout', use: { ...devices['Pixel 5'], browserName: 'chromium' } },
  ],
  webServer: {
    command: 'node serve.mjs',
    url: 'http://127.0.0.1:4199/etc-camera-web/',
    reuseExistingServer: false,
    timeout: 15000,
    env: { PORT: '4199', BASE_PATH: '/etc-camera-web/' },
  },
});
