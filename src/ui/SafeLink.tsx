import { safeHttpUrl } from '../notes'

// A web address shown as a link only if `safeHttpUrl` accepts it (M-7, ADR 0006); otherwise it is
// plain text. The text shows the full address, or `label` when given (the address as it appears in
// a note's text, perhaps split over two lines); the `href` is always the checked, normalised one.
export function SafeLink({ url, label }: { url: string; label?: string }) {
  const href = safeHttpUrl(url)
  if (!href) return <span>{url}</span>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {label ?? url}
    </a>
  )
}
