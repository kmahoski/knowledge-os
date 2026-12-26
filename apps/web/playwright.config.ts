import { defineConfig } from '@playwright/test'
import { testPort } from './lib/identity'
const baseURL = 'http://127.0.0.1:' + testPort
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || 'chrome',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: {
    command: 'NEXT_TELEMETRY_DISABLED=1 next start -H 127.0.0.1 -p ' + testPort,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 45000,
  },
})
