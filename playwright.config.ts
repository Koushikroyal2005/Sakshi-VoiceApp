import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5183', headless: true, trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'node server/dev.mjs --host 127.0.0.1 --port 5183 --strictPort',
      url: 'http://127.0.0.1:5183',
      env: { SAKSHI_DB_PATH: ':memory:', SAKSHI_API_PORT: '8793' },
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 5184 --strictPort',
      url: 'http://127.0.0.1:5184',
      reuseExistingServer: false,
      timeout: 120000,
    },
  ],
})
