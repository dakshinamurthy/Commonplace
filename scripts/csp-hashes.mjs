// The demo's Content-Security-Policy (D-13, M-1, F-1). The demo is one HTML file with its script and
// style inlined, so the policy cannot say `'self'`: it lists the SHA-256 hash of each inline block
// instead. `'unsafe-inline'` is never used. The hashes are computed from the finished file, so a
// change to a block changes its hash in the same build.
import { createHash } from 'node:crypto'

const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
const INLINE_STYLE = /<style\b[^>]*>([\s\S]*?)<\/style>/gi
const STYLESHEET_LINK = /<link\b[^>]*rel=["']?stylesheet/i
const EXISTING_POLICY = /<meta\b[^>]*http-equiv=["']?content-security-policy/i
const CHARSET_META = /<meta\b[^>]*charset[^>]*>/i

const hashOf = (block) => `'sha256-${createHash('sha256').update(block).digest('base64')}'`

// A script block is "inline" when it has no `src`; a `src` here means the build did not inline it.
function scriptBlocks(html) {
  const blocks = []
  for (const [, attributes, code] of html.matchAll(INLINE_SCRIPT)) {
    if (/\bsrc\s*=/i.test(attributes)) throw new Error('The demo page still loads an external script; the build must inline it.')
    blocks.push(code)
  }
  return blocks
}

// The policy for this page: every inline script and style block by hash, and nothing from the network.
// The demo has no WebAssembly, so script-src is hashes only (D-13, M-1); `default-src 'none'` closes everything else.
export function demoCsp(html) {
  if (STYLESHEET_LINK.test(html)) throw new Error('The demo page still loads an external stylesheet; the build must inline it.')
  const scripts = scriptBlocks(html)
  if (scripts.length === 0) throw new Error('The demo page has no inline script, so the app was not inlined.')
  const styles = [...html.matchAll(INLINE_STYLE)].map((match) => match[1])
  return [
    "default-src 'none'",
    `script-src ${scripts.map(hashOf).join(' ')}`,
    ...(styles.length > 0 ? [`style-src ${styles.map(hashOf).join(' ')}`] : []),
    'img-src blob: data:',
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
  ].join('; ')
}

// The page with its policy as a `<meta>` right after the charset, so it comes before every block it covers.
export function withDemoCsp(html) {
  if (EXISTING_POLICY.test(html)) throw new Error('The demo page already has a Content-Security-Policy.')
  const meta = `<meta http-equiv="Content-Security-Policy" content="${demoCsp(html)}" />`
  if (!CHARSET_META.test(html)) throw new Error('The demo page has no charset meta tag to put the policy after.')
  return html.replace(CHARSET_META, (charset) => `${charset}${meta}`)
}
