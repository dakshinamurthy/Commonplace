import { describe, expect, it } from 'vitest'
import { safeHttpUrl } from './safeUrl'

// M-7: used here on write (T-002); the full TC-SEC-007 table and the href render checks are T-003.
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
