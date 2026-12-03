import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { withDemoCsp } from './scripts/csp-hashes.mjs'

// The standalone demo (D-13): the same app built into one HTML file that works opened from disk.
// The demo has its own database name (M-11); and `public/` is not copied, so the OCR files stay out
// (security E-1: there is no OCR in the demo). `npm run build:demo` runs this.
const OUT_FILE = 'commonplace-demo.html'

// Runs after vite-plugin-singlefile has inlined script and style: the policy lists their hashes (M-1).
const demoCsp: Plugin = {
  name: 'commonplace-demo-csp',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') throw new Error('The demo build produced no index.html')
      delete bundle['index.html']
      this.emitFile({ type: 'asset', fileName: OUT_FILE, source: withDemoCsp(withoutIcon(String(page.source))) })
    },
  },
}

// The app icon is a file in `public/`, which the demo leaves out, and the demo's img-src does not
// allow file: anyway; so the one-file demo has no icon rather than a blocked one.
function withoutIcon(html: string): string {
  return html.replace(/\s*<link rel="icon"[^>]*>/, '')
}

export default defineConfig({
  plugins: [react(), viteSingleFile(), demoCsp],
  publicDir: false,
  build: { outDir: 'dist-demo', emptyOutDir: true },
  define: {
    'import.meta.env.VITE_DEMO': JSON.stringify('true'),
    'import.meta.env.VITE_DB_NAME': JSON.stringify('commonplace-demo'),
  },
})
