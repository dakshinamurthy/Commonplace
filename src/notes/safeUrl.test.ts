import { describe, expect, it } from 'vitest'
import { safeHttpUrl } from './safeUrl'

// M-7, TC-SEC-007: the URL table. Used on write (T-002) and on every `href` render (T-003).
describe('safeHttpUrl', () => {
  it.each([
    ['https://example.com/guide', 'https://example.com/guide'],
    ['http://a.b', 'http://a.b/'],
    ['HTTPS://Example.com/Path', 'https://example.com/Path'],
  ])('accepts %s', (input, expected) => {
    expect(safeHttpUrl(input)).toBe(expected)
  })

  it.each([
    ['javascript:alert(1)'],
    ['JaVaScRiPt:alert(1)'],
    ['\u0001javascript:alert(1)'],
    ['java\nscript:alert(1)'],
    ['data:text/html,<script>1</script>'],
    ['vbscript:x'],
    ['ftp://example.com'],
    ['//example.com'],
    ['https://user:pass@example.com'],
    ['not a url'],
    [''],
    [`https://example.com/${'a'.repeat(2048)}`],
  ])('refuses %j', (input) => {
    expect(safeHttpUrl(input)).toBeUndefined()
  })
})

// The rest of the TC-SEC-007 table: mixed case, control characters, other schemes, shapes that are
// not absolute addresses, credentials, and malformed input.
describe('safeHttpUrl, the full TC-SEC-007 table', () => {
  it.each([
    ['javascript: in upper case', 'JAVASCRIPT:alert(1)'],
    ['javascript: split by a tab', 'java\tscript:alert(1)'],
    ['javascript: after leading spaces and a control character', '  \u0000\u001fjavascript:alert(1)'],
    ['javascript: after a leading line break', '\njavascript:alert(1)'],
    ['data: with an image type', 'data:image/svg+xml,<svg onload=alert(1)>'],
    ['vbscript: in mixed case', 'VbScript:msgbox(1)'],
    ['file:', 'file:///etc/passwd'],
    ['blob:', 'blob:https://example.com/4c1f'],
    ['a protocol-relative address', '//evil.example/x'],
    ['a backslash-style relative address', '\\\\evil.example\\x'],
    ['a relative path', '/notes/1'],
    ['an address with only a user name', 'https://user@example.com/'],
    ['an address with only a password', 'https://:secret@example.com/'],
    ['an unfinished address', 'https://'],
    ['a host that is not valid', 'https://exa mple.com'],
    ['a scheme alone', 'https:'],
  ])('refuses %s', (_name, input) => {
    expect(safeHttpUrl(input)).toBeUndefined()
  })

  it.each([
    ['a leading control character', '\u0001https://example.com/a'],
    ['a tab inside the address', 'https://exa\tmple.com/a'],
    ['surrounding spaces', '  https://example.com/a  '],
  ])('accepts %s only as the clean normalised address', (_name, input) => {
    const href = safeHttpUrl(input)

    expect(href).toBe('https://example.com/a')
    // eslint-disable-next-line no-control-regex
    expect(href).not.toMatch(/[\u0000-\u0020\u007f]/)
  })

  it('accepts an address of exactly 2048 characters and refuses one more', () => {
    const base = 'https://example.com/'

    expect(safeHttpUrl(base + 'a'.repeat(2048 - base.length))).toBeDefined()
    expect(safeHttpUrl(base + 'a'.repeat(2049 - base.length))).toBeUndefined()
  })

  it('never returns an address with a scheme other than http or https, for a batch of hostile input', () => {
    const hostile = ['javascript:1', 'data:,x', 'vbscript:x', 'file:///x', 'ftp://x', 'ws://x', 'about:blank', 'mailto:a@b.c']

    for (const input of hostile) expect(safeHttpUrl(input)).toBeUndefined()
  })
})
