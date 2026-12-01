const MAX_LENGTH = 100
const FALLBACK = 'untitled'
// Characters that mean something in a path, a wiki link or a link target (M-4), and control characters.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[/\\:*?"<>|#^[\]\u0000-\u001f\u007f-\u009f]/g
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/

// A title as a file name, without its `.md` (M-4, D-17): readable (lowercase, words joined by
// hyphens) and safe on every OS. A title with nothing usable left becomes "untitled".
export function safeFilename(title: string): string {
  const cleaned = title.replace(FORBIDDEN, '').normalize('NFC')
  const words = trimDotsAndSpaces(cleaned).toLowerCase().replace(/\s+/g, '-').replace(/-{2,}/g, '-')
  const shortened = trimDotsAndSpaces(Array.from(words).slice(0, MAX_LENGTH).join('')).normalize('NFC')
  // Windows reserves these even with an extension, so the part before the first dot decides.
  const stem = shortened.split('.')[0] ?? ''
  if (shortened === '' || WINDOWS_RESERVED.test(stem)) return FALLBACK
  return shortened
}

function trimDotsAndSpaces(text: string): string {
  return text.replace(/^[. ]+|[. ]+$/g, '')
}

// One `.md` name per title, in order. Macs and Windows ignore case, so a clash is judged on the
// NFC, lowercase name; the later note gets `-2`, `-3` (D-17). The result is what links point at.
export function assignFilenames(titles: string[]): string[] {
  const taken = new Set<string>()
  return titles.map((title) => {
    const base = safeFilename(title)
    let name = `${base}.md`
    for (let attempt = 2; taken.has(clashKey(name)); attempt++) name = `${base}-${attempt}.md`
    taken.add(clashKey(name))
    return name
  })
}

function clashKey(name: string): string {
  return name.normalize('NFC').toLowerCase()
}
