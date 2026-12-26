import { defineConfig } from '@playwright/test'
import app from './playwright.config'

export default defineConfig({
  ...app,
  testDir: './bench',
  timeout: 180_000,
  use: { ...app.use, viewport: { width: 1280, height: 720 } },
})
