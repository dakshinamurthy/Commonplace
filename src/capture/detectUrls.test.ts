import { describe, expect, it } from 'vitest'
import { detectUrls } from './detectUrls'

// TC-019: only http(s) addresses are picked out of OCR text (R-002, M-7).
describe('TC-019 detectUrls', () => {
  it('finds the two http(s) URLs and ignores javascript: and ftp:', () => {
    const text = 'See https://example.com/guide and http://a.b then javascript:x or ftp://x'

    expect(detectUrls(text)).toEqual(['https://example.com/guide', 'http://a.b/'])
  })

  it('keeps each URL once, in the order first seen', () => {
    expect(detectUrls('https://b.example https://a.example https://b.example')).toEqual(['https://b.example/', 'https://a.example/'])
  })

  it('drops the punctuation that ends a sentence, but keeps a balanced bracket in the address', () => {
    const text = 'Read https://a.example/x. (also https://b.example/y), "https://c.example/z"; https://en.example/wiki/Foo_(bar)!'

    expect(detectUrls(text)).toEqual([
      'https://a.example/x',
      'https://b.example/y',
      'https://c.example/z',
      'https://en.example/wiki/Foo_(bar)',
    ])
  })

  it('accepts an upper-case scheme and returns the normalised address', () => {
    expect(detectUrls('HTTPS://Example.com/Path')).toEqual(['https://example.com/Path'])
  })

  it.each([
    ['an address with credentials', 'https://user:pass@example.com/'],
    ['an address with no host', 'https://'],
    ['an address over 2048 characters', `https://example.com/${'a'.repeat(2048)}`],
  ])('leaves out %s', (_name, text) => {
    expect(detectUrls(`${text} https://ok.example`)).toEqual(['https://ok.example/'])
  })

  it('returns nothing for text without a URL', () => {
    expect(detectUrls('')).toEqual([])
    expect(detectUrls('no links, just www.example.com')).toEqual([])
  })

  it('reports at most 100 URLs, the most a note may hold (M-12)', () => {
    const text = Array.from({ length: 150 }, (_, i) => `https://example.com/${i}`).join(' ')

    expect(detectUrls(text)).toHaveLength(100)
  })

  it.each([
    ['one very long run of schemes', 'http://'.repeat(200_000)],
    ['one very long address', `https://${'a'.repeat(1_000_000)}`],
    ['many unfinished schemes', 'https:/ '.repeat(200_000)],
    ['trailing punctuation without end', `https://a.example/${'.'.repeat(500_000)}`],
    ['trailing closing brackets without end', `https://a.example/${')'.repeat(500_000)}`],
  ])('takes linear time on %s (M-7)', (_name, text) => {
    const started = performance.now()
    detectUrls(text)
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
