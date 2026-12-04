// A digest file: a markdown file another program writes into the watched folder (the daily tech
// newsletter digest, 2026-12-04 request), whose articles each land in the inbox as a link draft.
// It is marked by front matter, and has one article per line:
//
//   ---
//   commonplace: digest
//   ---
//   - [Article title](https://publisher.example/article) — why it is worth reading
//     tags: ai-agents, evals
//     text: what the article says, in a few sentences
//
// The indented `tags:` (up to 5, comma-separated) and `text:` lines are optional; the program that
// writes the file reads each article for them (the digest task does, 2026-12-04 request), so
// Commonplace never fetches the article itself. Other lines are ignored, so the file can carry
// headings and notes for a human reader too.

export type DigestLink = { url: string; title: string; summary: string; tags: string[] }

export const MAX_DIGEST_LINKS = 50
export const MAX_DIGEST_TAGS = 5
const MAX_SUMMARY = 4000
const DETAIL = /^\s+(tags|text):\s*(.*)$/
const MARKER = /^---\r?\n(?:.*\r?\n)*?commonplace:\s*digest\s*\r?\n(?:.*\r?\n)*?---\r?\n/
const ARTICLE = /^\s*[-*]\s+(?:\[[ xX]\]\s+)?\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*(?:[—–:-]\s*(.*))?$/

export function isDigest(text: string): boolean {
  return MARKER.test(text)
}

// The digest's articles, once each by address, in file order; at most MAX_DIGEST_LINKS. An
// article's text is its why, then the text the digest gives, a blank line between.
export function digestLinks(text: string): DigestLink[] {
  const seen = new Set<string>()
  type Read = DigestLink & { why: string; body: string }
  const links: Read[] = []
  let current: Read | undefined
  for (const line of text.replace(MARKER, '').split(/\r?\n/)) {
    const detail = DETAIL.exec(line)
    if (detail && current) addDetail(current, detail[1]!, detail[2]!)
    if (detail) continue
    const match = ARTICLE.exec(line)
    current = undefined
    if (!match || seen.has(match[2]!)) continue
    seen.add(match[2]!)
    current = { title: match[1]!.trim().slice(0, 200), url: match[2]!, summary: '', tags: [], why: (match[3] ?? '').trim(), body: '' }
    links.push(current)
  }
  return links.slice(0, MAX_DIGEST_LINKS).map(({ title, url, tags, why, body }) => ({ title, url, tags, summary: [why, body].filter(Boolean).join('\n\n').slice(0, MAX_SUMMARY) }))
}

function addDetail(link: { tags: string[]; body: string }, kind: string, value: string): void {
  if (kind === 'text') link.body = value.trim()
  else link.tags = [...new Set(value.split(',').map((tag) => tag.trim().replace(/^#+/, '').toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, MAX_DIGEST_TAGS)
}
