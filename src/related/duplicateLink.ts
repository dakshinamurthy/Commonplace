import type { Note } from '../notes'

// URL notes D-7: the kept note that already has one of the draft's links, or undefined. Links are
// compared in their standard written form, so `HTTPS://GitHub.com/a` matches `https://github.com/a`.
// It only warns; Keep is never refused.
export function findDuplicateLink(urls: string[], notes: Note[]): Note | undefined {
  const wanted = new Set(urls.flatMap(standardForm))
  if (wanted.size === 0) return undefined
  return notes.find((note) => note.urls.flatMap(standardForm).some((url) => wanted.has(url)))
}

function standardForm(url: string): string[] {
  try {
    return [new URL(url).href]
  } catch {
    return [] // not an address: it cannot match one
  }
}
