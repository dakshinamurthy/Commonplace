// A digest file: a markdown file another program writes into the watched folder (the daily tech
// newsletter digest, 2026-12-04 request), whose articles each land in the inbox as a link draft.
// It is marked by front matter, and has one article per line:
//
//   ---
//   commonplace: digest
//   ---
//   - [Article title](https://publisher.example/article) — why it is worth reading
//
// Other lines are ignored, so the file can carry headings and notes for a human reader too.

export type DigestLink = { url: string; title: string; summary: string }

export const MAX_DIGEST_LINKS = 50
const MARKER = /^---\r?\n(?:.*\r?\n)*?commonplace:\s*digest\s*\r?\n(?:.*\r?\n)*?---\r?\n/
const ARTICLE = /^\s*[-*]\s+(?:\[[ xX]\]\s+)?\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*(?:[—–:-]\s*(.*))?$/

export function isDigest(text: string): boolean {
  return MARKER.test(text)
}

// The digest's articles, once each by address, in file order; at most MAX_DIGEST_LINKS.
export function digestLinks(text: string): DigestLink[] {
  const seen = new Set<string>()
  const links: DigestLink[] = []
  for (const line of text.replace(MARKER, '').split(/\r?\n/)) {
    const match = ARTICLE.exec(line)
    if (!match || seen.has(match[2]!)) continue
    seen.add(match[2]!)
    links.push({ title: match[1]!.trim().slice(0, 200), url: match[2]!, summary: (match[3] ?? '').trim().slice(0, 2000) })
  }
  return links.slice(0, MAX_DIGEST_LINKS)
}
