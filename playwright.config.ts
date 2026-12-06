import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { launchAgentsFolder } from './e2e/fixtures/launchAgents'

const DEV_URL = 'http://localhost:5173'
const PREVIEW_URL = 'http://localhost:4173'
const STORE_URL = 'http://127.0.0.1:5181/api/store/counts'
// Recipe runs start Claude Code; tests use a stand-in so they run offline and touch no real site,
// and each server keeps its recipes in a fresh folder, never the user's ~/.commonplace. Schedules
// go to a stand-in launchctl and LaunchAgents folder, never the user's launchd. Followed repos are
// cloned by a stand-in git, never from GitHub.
// The LaunchAgents folder exists before the tests list it, as ~/Library/LaunchAgents does on a Mac;
// a clean CI runner has none until the first schedule is installed.
const launchAgents = (port: number) => {
  const folder = launchAgentsFolder(port)
  mkdirSync(folder, { recursive: true })
  return folder
}
const recipeServer = (port: number) => ({
  COMMONPLACE_CLAUDE: new URL('./e2e/fixtures/fake-claude.mjs', import.meta.url).pathname,
  COMMONPLACE_HOME: mkdtempSync(join(tmpdir(), 'commonplace-e2e-')),
  COMMONPLACE_LAUNCHCTL: new URL('./e2e/fixtures/fake-launchctl.mjs', import.meta.url).pathname,
  COMMONPLACE_GIT: new URL('./e2e/fixtures/fake-git.mjs', import.meta.url).pathname,
  COMMONPLACE_LAUNCH_AGENTS: launchAgents(port),
})

// `dev` is the quick loop on the Vite dev server; `preview` runs the production build, the only
// place CSP and header checks mean anything (security F-16, M-16). CI runs `preview`. Both talk to
// one DuckDB store of their own (data/e2e.duckdb), which each test empties first, so the tests run
// one at a time.
export default defineConfig({
  testDir: 'e2e',
  // The verify smoke flow runs against the user's own launched app, with its own config.
  testIgnore: /smoke\//,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  workers: 1,
  projects: [
    {
      name: 'dev',
      testIgnore: [/headers\.spec\.ts/, /csp\.spec\.ts/, /smoke\//],
      use: { ...devices['Desktop Chrome'], baseURL: DEV_URL },
    },
    {
      name: 'preview',
      use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
    },
  ],
  webServer: [
    {
      command: 'npm run store',
      url: STORE_URL,
      // Docling is a stand-in too (pdf-ingest spike), so CI needs no Python.
      env: { COMMONPLACE_CLAUDE: 'e2e/fixtures/fake-claude.mjs', COMMONPLACE_PYTHON: 'e2e/fixtures/fake-docling.mjs', COMMONPLACE_DB: 'data/e2e.duckdb', COMMONPLACE_STORE_PORT: '5181' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev -- --port 5173',
      env: { COMMONPLACE_STORE_PORT: '5181', ...recipeServer(5173) },
      url: DEV_URL,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run build && npx vite preview --port 4173',
      env: { COMMONPLACE_STORE_PORT: '5181', ...recipeServer(4173) },
      url: PREVIEW_URL,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
