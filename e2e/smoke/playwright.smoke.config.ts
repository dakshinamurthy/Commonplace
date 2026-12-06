import { defineConfig, devices } from '@playwright/test'

// The verify smoke flow (bob-verify): runs against the app the user launched with the command in
// .sdlc/config.yaml (verify.launch), with real Claude (and real Docling for PDFs), so it starts no servers of
// its own and stays out of the main suite (playwright.config.ts ignores e2e/smoke).
export default defineConfig({
  testDir: '.',
  workers: 1,
  reporter: 'list',
  timeout: 5 * 60_000,
  use: { ...devices['Desktop Chrome'], baseURL: process.env.SMOKE_BASE_URL ?? 'http://localhost:5173' },
})
