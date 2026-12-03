import { describe, expect, it } from 'vitest'
import { detectUrls, findUrls } from './detectUrls'

// TC-019: only http(s) addresses are picked out of OCR text (R-002, M-7).
describe('TC-019 detectUrls', () => {
  it('finds the two http(s) URLs and ignores javascript: and ftp:', () => {
    const text = 'See https://example.com/guide and http://a.b/c then javascript:x or ftp://x'

    expect(detectUrls(text)).toEqual(['https://example.com/guide', 'http://a.b/c'])
  })

  it('keeps each URL once, in the order first seen', () => {
    expect(detectUrls('https://b.example/1 https://a.example/2 https://b.example/1')).toEqual(['https://b.example/1', 'https://a.example/2'])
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
    expect(detectUrls(`${text} https://ok.example/page`)).toEqual(['https://ok.example/page'])
  })

  it('leaves out home pages: a site with no path, query or fragment', () => {
    const text = 'https://x.com https://colab.google.com/ http://a.b and https://example.com/guide'

    expect(detectUrls(text)).toEqual(['https://example.com/guide'])
  })

  it('keeps a site root that carries a query or fragment, since that names a page', () => {
    expect(detectUrls('https://blog.example/?p=12 https://app.example/#/notes')).toEqual([
      'https://blog.example/?p=12',
      'https://app.example/#/notes',
    ])
  })

  // OCR breaks a long address where the line wraps; the screenshot this came from had all three.
  it('joins an address that OCR split across two lines', () => {
    const text = [
      'The launcher: https://github.com/',
      'alesha-pro/tools/tree/main/colab-g4-glm53',
      "Alexey's post: https://x.com/superalesha/status/",
      '2126011712692224264',
      'Google AI plans (Colab units per tier): https://',
      'one.google.com/about/google-ai-plans/',
    ].join('\n')

    expect(detectUrls(text)).toEqual([
      'https://github.com/alesha-pro/tools/tree/main/colab-g4-glm53',
      'https://x.com/superalesha/status/2126011712692224264',
      'https://one.google.com/about/google-ai-plans/',
    ])
  })

  // OCR may put a blank line or indentation between the halves (seen with x.com/<user>/status/<id>).
  it.each([
    ['a blank line', 'Post: https://x.com/superalesha/status/\n\n2126011712692224264'],
    ['indentation', 'Post: https://x.com/superalesha/status/\n   2126011712692224264'],
    ['a Windows line break and a blank line', 'Post: https://x.com/superalesha/status/\r\n \r\n2126011712692224264'],
  ])('joins the halves of an address across %s', (_name, text) => {
    expect(detectUrls(text)).toEqual(['https://x.com/superalesha/status/2126011712692224264'])
  })

  it('does not join across two blank lines, which end a paragraph', () => {
    expect(detectUrls('See https://example.com/docs/\n\n\n2026 plans')).toEqual(['https://example.com/docs/'])
  })

  // Found by verify (2026-12-03): the rest of the address was one path word with a hyphen.
  it.each([
    ['a hyphenated slug', 'Read more: https://example.com/blog/\nagent-loops', 'https://example.com/blog/agent-loops'],
    ['a file name', 'Spec: https://example.com/docs/\nreadme.md', 'https://example.com/docs/readme.md'],
    ['a query', 'Watch: https://www.youtube.com/watch?\nv=abc123', 'https://www.youtube.com/watch?v=abc123'],
  ])('joins an address whose next line is %s', (_name, text, url) => {
    expect(detectUrls(text)).toEqual([url])
  })

  it('does not join an ordinary word on the next line', () => {
    expect(detectUrls('See https://example.com/guide/\nNext we look at tags')).toEqual(['https://example.com/guide/'])
    expect(detectUrls('Home: https://github.com/\nThen sign in')).toEqual([])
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

// Where each address sits in the text, so the note can show it as a link in place.
describe('findUrls', () => {
  it('gives each address its place in the text, without the sentence punctuation after it', () => {
    const text = 'Read https://example.com/guide. Then https://x.com and (https://example.com/talk)'

    expect(findUrls(text)).toEqual([
      { start: 5, end: 30, href: 'https://example.com/guide' },
      { start: 56, end: 80, href: 'https://example.com/talk' },
    ])
  })

  it('covers both lines of an address OCR split, so the whole address is one link', () => {
    const text = 'Post: https://x.com/superalesha/status/\n2126011712692224264 end'

    const [found] = findUrls(text)
    expect(text.slice(found?.start, found?.end)).toBe('https://x.com/superalesha/status/\n2126011712692224264')
    expect(found?.href).toBe('https://x.com/superalesha/status/2126011712692224264')
  })
})
