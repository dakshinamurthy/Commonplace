import { describe, expect, it, vi } from 'vitest'
import { pageMeta, readHead } from './pageMeta'

const html = (head: string) => `<!doctype html><html><head>${head}</head><body><h1>Not this</h1></body></html>`
const page = (body: string, init: ResponseInit = {}) =>
  new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, ...init })

// TC-004 (R-004, D-4): what a page's head says it is, as plain text.
describe('TC-004 readHead', () => {
  it('prefers og:title and og:description over <title> and the description meta', () => {
    const head = html(`<title>Plain</title><meta property="og:title" content="OG title">
      <meta name="description" content="Plain summary"><meta property="og:description" content="OG summary">`)

    expect(readHead(head)).toEqual({ title: 'OG title', summary: 'OG summary' })
  })

  it('falls back to <title> and the description meta, in either quote style and attribute order', () => {
    const head = html(`<TITLE>  Agent   loops\n explained </TITLE><meta content='Why loops beat chains' name='description'>`)

    expect(readHead(head)).toEqual({ title: 'Agent loops explained', summary: 'Why loops beat chains' })
  })

  it('decodes entities and drops markup, so the result is text', () => {
    const head = html(`<title>Tom &amp; Jerry &#8211; &lt;b&gt;bold&lt;/b&gt; &#x27;x&#x27;</title><meta name="description" content="a <b>b</b> c">`)

    expect(readHead(head)).toEqual({ title: "Tom & Jerry – <b>bold</b> 'x'", summary: 'a b c' })
  })

  it('reads only the head, and gives empty strings when it says nothing', () => {
    expect(readHead('<html><head></head><body><title>In body</title></body></html>')).toEqual({ title: '', summary: '' })
    expect(readHead('')).toEqual({ title: '', summary: '' })
  })
})

// TC-006 (R-004, D-9): only https addresses are fetched; the rest are refused before any request.
describe('TC-006 refusals', () => {
  it.each([['http://a.b/c'], ['nope'], [''], ['javascript:alert(1)'], ['ftp://a.b/c']])('refuses %j with 400 https-only', async (url) => {
    const fetchPage = vi.fn()

    expect(await pageMeta(url, fetchPage)).toEqual({ status: 400, body: { error: 'https-only' } })
    expect(fetchPage).not.toHaveBeenCalled()
  })
})

// TC-007 (R-005): a page that cannot be read is one answer, so the app shows one message.
describe('TC-007 unreadable pages', () => {
  it.each([
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['a 404', () => Promise.resolve(page(html('<title>Gone</title>'), { status: 404 }))],
    ['an image', () => Promise.resolve(new Response('png', { headers: { 'content-type': 'image/png' } }))],
    ['a page with no title', () => Promise.resolve(page(html('<meta name="description" content="only this">')))],
  ])('answers 502 unreadable for %s', async (_name, fetchPage) => {
    expect(await pageMeta('https://example.com/post', fetchPage)).toEqual({ status: 502, body: { error: 'unreadable' } })
  })
})

// TC-008 (R-004): a readable page answers with its title and summary.
describe('TC-008 a readable page', () => {
  it('answers 200 with the title and summary, having fetched the given address', async () => {
    const fetchPage = vi.fn(() => Promise.resolve(page(html('<title>Post</title><meta name="description" content="About it">'))))

    expect(await pageMeta('https://example.com/post', fetchPage)).toEqual({ status: 200, body: { title: 'Post', summary: 'About it' } })
    expect(fetchPage).toHaveBeenCalledWith('https://example.com/post')
  })
})

// The head comes from any site, so parsing must stay linear on hostile input (as detectUrls, M-7).
describe('readHead on hostile input', () => {
  it.each([
    ['an unclosed meta', `<head><meta name="description" content="${'a'.repeat(500_000)}`],
    ['many unterminated quotes', `<head><meta ${'"'.repeat(300_000)}</head>`],
    ['a huge entity run', `<head><title>${'&#x'.repeat(200_000)}</title></head>`],
  ])('takes linear time on %s', (_name, text) => {
    const started = performance.now()
    readHead(text)
    expect(performance.now() - started).toBeLessThan(1000)
  })
})

// TC-005 (URL notes R-012): a YouTube video's title and channel come from YouTube's oEmbed.
describe('TC-005 YouTube', () => {
  const oembed = (title: string, author: string) =>
    new Response(JSON.stringify({ title, author_name: author }), { status: 200, headers: { 'content-type': 'application/json' } })

  it.each([['https://www.youtube.com/watch?v=abc123'], ['https://youtu.be/abc123'], ['https://m.youtube.com/watch?v=abc123']])(
    'asks oEmbed for %s and answers its title and "by" the channel',
    async (url) => {
      const fetchPage = vi.fn(() => Promise.resolve(oembed('Agent loops, live', 'Ana Ruiz')))

      expect(await pageMeta(url, fetchPage)).toEqual({ status: 200, body: { title: 'Agent loops, live', summary: 'by Ana Ruiz' } })
      expect(fetchPage).toHaveBeenCalledWith(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`)
    },
  )

  it('answers unreadable when oEmbed refuses (a private or removed video)', async () => {
    const fetchPage = vi.fn(() => Promise.resolve(new Response('Unauthorized', { status: 401 })))

    expect(await pageMeta('https://www.youtube.com/watch?v=private', fetchPage)).toEqual({ status: 502, body: { error: 'unreadable' } })
  })
})
