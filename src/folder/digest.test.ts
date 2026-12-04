import { expect, test } from 'vitest'
import { digestLinks, isDigest, MAX_DIGEST_LINKS } from './digest'

const DIGEST = `---
commonplace: digest
date: 2026-12-04
---
# Tech Digest — Fri 04 Dec 2026

## Reading list
- [ ] [Context engineering for agents](https://www.langchain.com/blog/context-engineering) — why retrieval beats bigger prompts
  tags: AI-agents, #context, ai-agents
  text: The post argues that what goes into the window matters more than its size.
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

test('each article line becomes a link with its title, why, text and tags, once per address, web links only', () => {
  expect(digestLinks(DIGEST)).toEqual([
    {
      title: 'Context engineering for agents',
      url: 'https://www.langchain.com/blog/context-engineering',
      summary: 'why retrieval beats bigger prompts\n\nThe post argues that what goes into the window matters more than its size.',
      tags: ['ai-agents', 'context'],
    },
    { title: 'Cursor 2.1 changelog', url: 'https://cursor.com/changelog/2-1', summary: 'plan mode and background agents', tags: [] },
  ])
})

test(`at most ${MAX_DIGEST_LINKS} articles are taken`, () => {
  const lines = Array.from({ length: 60 }, (_, i) => `- [A${i}](https://a.org/${i})`).join('\n')
  expect(digestLinks(`---\ncommonplace: digest\n---\n${lines}`)).toHaveLength(MAX_DIGEST_LINKS)
})

test('at most 5 tags are taken from an article', () => {
  const [link] = digestLinks('---\ncommonplace: digest\n---\n- [A](https://a.org/x)\n  tags: a, b, c, d, e, f, g')
  expect(link?.tags).toEqual(['a', 'b', 'c', 'd', 'e'])
})

test('a large file with unclosed front matter is read in linear time and is no digest', () => {
  const text = '---\n' + 'commonplace: digest\n'.repeat(50_000)
  const started = performance.now()
  expect(isDigest(text)).toBe(false)
  expect(performance.now() - started).toBeLessThan(200)
})
