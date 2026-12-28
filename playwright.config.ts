import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  use: {
    channel: process.env.CHROME_CHANNEL || 'chrome',
    trace: 'retain-on-failure',
    contextOptions: { reducedMotion: 'reduce' },
    actionTimeout: 5500,
  },
  timeout: 25000,
  workers: 2,
  reporter: 'list',
})
