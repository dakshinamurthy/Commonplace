import { defineConfig, devices } from '@playwright/test'

const DEV_URL = 'http://localhost:5173'
const PREVIEW_URL = 'http://localhost:4173'

// Two projects: `dev` is the quick loop on the Vite dev server; `preview` runs the production
// build, the only place CSP and header checks mean anything (security F-16, M-16). CI runs `preview`.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  projects: [
    {
      name: 'dev',
      testIgnore: /headers\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: DEV_URL },
    },
    {
      name: 'preview',
      use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
    },
  ],
  webServer: [
    {
      command: 'npm run dev -- --port 5173',
      url: DEV_URL,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run build && npx vite preview --port 4173',
      url: PREVIEW_URL,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
