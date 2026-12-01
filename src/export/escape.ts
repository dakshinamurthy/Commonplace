// What makes untrusted note text safe to write into a Markdown file (F-3, M-3, CWE-116). Markdown
// tools run code from fenced blocks (Dataview), `<% %>` (Templater) and `{{ }}` (templates), open
// `[[wiki links]]`, and render raw HTML; none of that may come out of OCR text.

// A line that opens a code fence, after optional spaces and block-quote markers.
const FENCE_LINE = /^([ \t]*(?:>[ \t]*)*)(`{3,}|~{3,})/gm

// For the note body: every `<` becomes `&lt;`, runs of `[` or `{` are backslash-escaped one by one
// (so `[[`, `![[` and `{{` never appear), and a line-leading fence loses its first character's
// meaning.
export function escapeBody(text: string): string {
  return text
    .replace(/</g, '&lt;')
    .replace(/\[{2,}/g, (run) => '\\['.repeat(run.length))
    .replace(/\{{2,}/g, (run) => '\\{'.repeat(run.length))
    .replace(FENCE_LINE, (_line, lead: string, fence: string) => `${lead}\\${fence}`)
}

// For the text of a link `[text](file.md)`: the brackets and angle brackets that would end the link
// or start another are escaped, and a line break becomes a space.
export function escapeLinkText(title: string): string {
  return title
    .replace(/\r\n|[\r\n\u2028\u2029]/g, ' ')
    .replace(/[\\[\]]/g, (char) => `\\${char}`)
    .replace(/</g, '&lt;')
}

// For the target of a link: percent-encoded, with the parentheses `encodeURIComponent` leaves alone,
// so a file name can never close the link early.
export function encodeLinkTarget(filename: string): string {
  return encodeURIComponent(filename).replace(/[()]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

// One front-matter value (M-3): JSON is valid YAML, and its escapes keep a value on one line. JSON
// leaves U+2028, U+2029 and U+0085 raw, which YAML treats as line breaks, so they are escaped too.
export function frontMatterValue(value: string | string[]): string {
  return JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
}
