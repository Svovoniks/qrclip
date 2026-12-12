import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

if (existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0'
}

const address = 'http://127.0.0.1:4173/'

export default defineConfig({
  testDir: './tests',
  workers: 3,
  timeout: 25_000,
  expect: { timeout: 6000 },
  reporter: 'list',
  use: {
    baseURL: address,
    launchOptions: { timeout: 20_000 },
    viewport: { width: 1366, height: 840 },
    reducedMotion: 'reduce',
    colorScheme: 'light',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' }, testIgnore: '**/stream.spec.mjs' },
    { name: 'firefox', use: { browserName: 'firefox' }, testIgnore: '**/stream.spec.mjs' },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: address,
    reuseExistingServer: false,
  },
})
