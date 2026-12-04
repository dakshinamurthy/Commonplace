import { defineConfig, devices } from '@playwright/test'

const DEV_URL = 'http://localhost:5173'
const PREVIEW_URL = 'http://localhost:4173'
// The demo's files belong to the `demo` projects only; the other two projects must not pick them up.
// Recipe runs start Claude Code; tests use a stand-in so they run offline and touch no real site.
const FAKE_CLAUDE = { COMMONPLACE_CLAUDE: new URL('./e2e/fixtures/fake-claude.mjs', import.meta.url).pathname }
const DEMO_FILES = /demo\.(spec|setup)\.ts/

// `dev` is the quick loop on the Vite dev server; `preview` runs the production build, the only
// place CSP and header checks mean anything (security F-16, M-16); `demo` opens the standalone demo
// from disk. CI runs `preview` and `demo`.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  projects: [
    {
      name: 'dev',
      testIgnore: [/headers\.spec\.ts/, /csp\.spec\.ts/, DEMO_FILES],
      use: { ...devices['Desktop Chrome'], baseURL: DEV_URL },
    },
    {
      name: 'preview',
      testIgnore: DEMO_FILES,
      use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
    },
    // E2E-009: the standalone demo opened from disk (`file://`), so it needs no baseURL. Its build
    // runs first as its own project, so `--project=demo` always tests a fresh `npm run build:demo`.
    { name: 'demo-build', testMatch: /demo\.setup\.ts/ },
    {
      name: 'demo',
      testMatch: /demo\.spec\.ts/,
      dependencies: ['demo-build'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npm run dev -- --port 5173',
      url: DEV_URL,
      env: FAKE_CLAUDE,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run build && npx vite preview --port 4173',
      url: PREVIEW_URL,
      env: FAKE_CLAUDE,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
