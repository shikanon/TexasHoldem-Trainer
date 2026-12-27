import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  use: { baseURL: 'http://127.0.0.1:4178', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 768 } } },
    ...(process.env.WEBKIT ? [{ name: 'webkit', use: { ...devices['iPhone 13'] } }] : []),
  ],
  workers: 3,
  timeout: 40_000,
  webServer: {
    env: { POKERLAB_FRIENDS_DIR: ':memory:' },
    command: 'npm run preview -- --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
  },
})
