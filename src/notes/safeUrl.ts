const MAX_URL_LENGTH = 2048

// The only gate a web address passes before it is stored or used as an `href` (M-7, ADR 0006).
// Returns the normalised address, or undefined when it is not a plain http(s) link.
export function safeHttpUrl(candidate: string): string | undefined {
  if (candidate.length > MAX_URL_LENGTH) return undefined
  const url = parseUrl(candidate)
  if (!url) return undefined
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (url.username !== '' || url.password !== '') return undefined
  return url.href
}

// `new URL` throws on text that is not an address; that is the "not safe" answer, not an error.
function parseUrl(candidate: string): URL | undefined {
  try {
    return new URL(candidate)
  } catch {
    return undefined
  }
}
