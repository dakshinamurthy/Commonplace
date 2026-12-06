import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { pageMetaPlugin } from './server/pageMetaPlugin.ts'
import { recipesPlugin } from './server/recipes/recipesPlugin.ts'
import { reposPlugin } from './server/repos/reposPlugin.ts'

// Served-build CSP (technical-design security table plus M-2). `unsafe-inline` is never allowed.
const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  // The OCR worker starts from its own file (`workerBlobURL: false`), so no `blob:` workers (M-8).
  "worker-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "style-src 'self'",
]

// A <meta> CSP cannot carry `frame-ancestors`, so the header version adds it (F-2, M-2).
const CSP_META = CSP_DIRECTIVES.join('; ')
const CSP_HEADER = `${CSP_META}; frame-ancestors 'none'`

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP_HEADER,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

// Build only: the dev server needs inline HMR scripts, so a CSP there would break it (F-16).
const cspMetaTag: Plugin = {
  name: 'commonplace-csp-meta',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META },
      injectTo: 'head-prepend',
    },
  ],
}

// The DuckDB store runs as its own local process (server/store/main.ts); the app reaches it on its
// own origin, so the CSP's connect-src 'self' still holds.
// The proxy keeps the page's own Host (Vite's string form would rewrite it to the store's), so the
// store's Origin-must-match-Host check passes for the app and fails for any other page (D-19).
const STORE_PROXY = {
  '/api/store': { target: `http://127.0.0.1:${process.env.COMMONPLACE_STORE_PORT ?? 5180}`, changeOrigin: false },
}

export default defineConfig({
  plugins: [react(), cspMetaTag, pageMetaPlugin(), recipesPlugin(), reposPlugin()],
  // `vite preview` stands in for the real host, which must send the same headers (M-2).
  // The Python venv (Docling, server/pdf) is not the app's code; watching it would be slow.
  // No CORS: Vite's default lets any localhost page read through the store proxy (F-6, D-19).
  server: { cors: false, proxy: STORE_PROXY, watch: { ignored: ['**/.venv/**'] } },
  preview: { cors: false, headers: SECURITY_HEADERS, proxy: STORE_PROXY },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts', 'tooling/**/*.test.ts'],
    // Tests never run the real `claude` CLI (server/store/claude.ts).
    env: { COMMONPLACE_CLAUDE: 'e2e/fixtures/fake-claude.mjs' },
  },
})
