import { expect, test } from 'vitest'
import { digestLinks, isDigest, MAX_DIGEST_LINKS } from './digest'

const DIGEST = `---
commonplace: digest
date: 2026-12-04
---
# Tech Digest — Fri 04 Dec 2026

## Reading list
- [ ] [Context engineering for agents](https://www.langchain.com/blog/context-engineering) — why retrieval beats bigger prompts
- [Cursor 2.1 changelog](https://cursor.com/changelog/2-1): plan mode and background agents
- [Context engineering for agents](https://www.langchain.com/blog/context-engineering) — the same article again
- A line with no link
- [Not a web link](javascript:alert(1)) — refused
`

test('a digest is known by its front matter', () => {
  expect(isDigest(DIGEST)).toBe(true)
  expect(isDigest('# Reading list\n- [x](https://a.org)')).toBe(false)
  expect(isDigest('---\ntitle: notes\n---\n')).toBe(false)
})

test('each article line becomes a link with its title and why, once per address, web links only', () => {
  expect(digestLinks(DIGEST)).toEqual([
    { title: 'Context engineering for agents', url: 'https://www.langchain.com/blog/context-engineering', summary: 'why retrieval beats bigger prompts' },
    { title: 'Cursor 2.1 changelog', url: 'https://cursor.com/changelog/2-1', summary: 'plan mode and background agents' },
  ])
})

test(`at most ${MAX_DIGEST_LINKS} articles are taken`, () => {
  const lines = Array.from({ length: 60 }, (_, i) => `- [A${i}](https://a.org/${i})`).join('\n')
  expect(digestLinks(`---\ncommonplace: digest\n---\n${lines}`)).toHaveLength(MAX_DIGEST_LINKS)
})
