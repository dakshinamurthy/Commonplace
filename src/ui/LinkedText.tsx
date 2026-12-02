import { findUrls } from '../capture'
import { SafeLink } from './SafeLink'

// Text with each web address in it shown as a link in place. The rest stays text (D-14). Only
// addresses `findUrls` found become links, through `SafeLink` like every other address (M-7), and
// home pages are left out. An address OCR split across two lines is one link over both lines.
export function LinkedText({ text }: { text: string }) {
  const parts: React.ReactNode[] = []
  let at = 0
  for (const url of findUrls(text)) {
    parts.push(text.slice(at, url.start))
    parts.push(<SafeLink key={url.start} url={url.href} label={text.slice(url.start, url.end)} />)
    at = url.end
  }
  parts.push(text.slice(at))
  return <>{parts}</>
}
