import { describe, expect, it } from 'vitest'
import { instagramUrl, parseCollections, parseSaved, toDraft } from './parseSaved'
import { fakeCollections, fakeSaved, savedItem } from './fakeExport'

const CAPTURED = '2026-12-04T10:00:00.000Z'
// 2026-03-04T00:00:00Z
const MARCH_4 = 1772582400

describe('UT-01/UT-02 toDraft', () => {
  it('builds the fallback title, tags and category from an item in a collection', () => {
    const draft = toDraft({ url: 'https://www.instagram.com/reel/Cx1/', kind: 'reel', author: 'slowfoodsunday', savedAt: MARCH_4, collection: 'Recipes' }, CAPTURED)
    expect(draft).toMatchObject({
      source: 'link', title: '＠slowfoodsunday · reel · saved 4 Mar', fetchStatus: 'done', ocrStatus: 'done', ocrText: '',
      urls: ['https://www.instagram.com/reel/Cx1/'], tags: ['slowfoodsunday', 'recipes', 'category:recipes'], capturedAt: CAPTURED,
    })
  })

  it('files an item in no collection under Uncategorised', () => {
    const draft = toDraft({ url: 'https://www.instagram.com/p/Cx2/', kind: 'post', author: 'typeandgrid', savedAt: MARCH_4 }, CAPTURED)
    expect(draft.title).toBe('＠typeandgrid · post · saved 4 Mar')
    expect(draft.tags).toEqual(['typeandgrid', 'category:uncategorised'])
  })
})

describe('UT-03 instagramUrl', () => {
  it.each([
    ['https://www.instagram.com/reel/Cx1/', 'https://www.instagram.com/reel/Cx1/', 'reel'],
    ['https://instagram.com/reel/Cx1?igsh=abc', 'https://www.instagram.com/reel/Cx1/', 'reel'],
    ['https://www.instagram.com/p/Cx2', 'https://www.instagram.com/p/Cx2/', 'post'],
    ['https://www.instagram.com/tv/Cx3/', 'https://www.instagram.com/tv/Cx3/', 'post'],
  ])('accepts %s', (raw, url, kind) => {
    expect(instagramUrl(raw)).toEqual({ url, kind })
  })

  it.each([
    'http://www.instagram.com/reel/Cx1/', 'https://evil.example/reel/Cx1/', 'https://www.instagram.com.evil.example/p/X/',
    'https://www.instagram.com/stories/someone/1/', 'https://www.instagram.com/constructor/X/', 'https://www.instagram.com/reel/a%2Fb/', 'javascript:alert(1)', 'not a url', '',
  ])('rejects %s', (raw) => {
    expect(instagramUrl(raw)).toBeUndefined()
  })
})

describe('UT-04/UT-05 parseSaved and parseCollections', () => {
  it('reads saved items, ignoring unknown fields, and counts unreadable ones', () => {
    const json = fakeSaved([savedItem('slowfoodsunday', 'reel/Cx1', MARCH_4), savedItem('x', 'stories/x/1', MARCH_4), { surprise: true }])
    const parsed = parseSaved(json)
    expect(parsed.ok && parsed.items).toEqual([{ url: 'https://www.instagram.com/reel/Cx1/', kind: 'reel', author: 'slowfoodsunday', savedAt: MARCH_4 }])
    expect(parsed.ok && parsed.unreadable).toBe(2)
  })

  it('trims and caps author names', () => {
    const parsed = parseSaved(fakeSaved([savedItem(`  ${'a'.repeat(100)}  `, 'p/Cx9', MARCH_4)]))
    expect(parsed.ok && parsed.items[0]?.author).toBe('a'.repeat(50))
  })

  it('refuses JSON that is not a saved-posts file', () => {
    expect(parseSaved({ something: [] }).ok).toBe(false)
    expect(parseSaved(null).ok).toBe(false)
  })

  it('maps each saved link to the collection it was added under', () => {
    const collections = parseCollections(fakeCollections({ Recipes: ['reel/Cx1'], [`  ${'D'.repeat(150)}`]: ['p/Cx2'] }))
    expect(collections.get('https://www.instagram.com/reel/Cx1/')).toBe('Recipes')
    expect(collections.get('https://www.instagram.com/p/Cx2/')).toBe('D'.repeat(41))
    expect(parseCollections({ nonsense: 1 }).size).toBe(0)
  })
})

describe('SEC-02/SEC-03 untrusted names and dates', () => {
  it('keeps only username characters in an author, so it cannot split into tags or spoof a title', () => {
    const parsed = parseSaved(fakeSaved([savedItem('evil, category:x\u202Egnp.exe', 'p/C1', MARCH_4), savedItem(',,,', 'p/C2', MARCH_4)]))
    expect(parsed.ok && parsed.items.map((item) => item.author)).toEqual(['evilcategoryxgnp.exe'])
    expect(parsed.ok && parsed.unreadable).toBe(1)
  })

  it('drops commas, control and direction characters from a collection name', () => {
    const collections = parseCollections(fakeCollections({ 'Recipes,\u202E Desserts\n': ['p/C1'] }))
    expect(collections.get('https://www.instagram.com/p/C1/')).toBe('Recipes Desserts')
  })

  it('drops colons from a collection name, so it cannot add a second category tag', () => {
    const collections = parseCollections(fakeCollections({ 'Category:Foo': ['p/C1'] }))
    const collection = collections.get('https://www.instagram.com/p/C1/')
    expect(collection).toBe('Category Foo')
    const draft = toDraft({ url: 'https://www.instagram.com/p/C1/', kind: 'post', author: 'someone', collection }, CAPTURED)
    expect(draft.tags?.filter((tag) => tag.startsWith('category:'))).toEqual(['category:category foo'])
  })

  it.each([[0], [-5], [Number.NaN], [1e20], ['soon']])('leaves the date out of the title when the timestamp is %s', (timestamp) => {
    const parsed = parseSaved(fakeSaved([savedItem('someone', 'p/C1', timestamp as number)]))
    const item = parsed.ok ? parsed.items[0]! : undefined
    expect(toDraft(item!, CAPTURED).title).toBe('＠someone · post')
  })
})
