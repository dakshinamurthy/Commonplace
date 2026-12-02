import { safeHttpUrl } from '../notes'

// A web address shown as a link only if `safeHttpUrl` accepts it (M-7, ADR 0006); otherwise it is
// plain text. The text always shows the full address, and the `href` is the checked, normalised one.
export function SafeLink({ url }: { url: string }) {
  const href = safeHttpUrl(url)
  if (!href) return <span>{url}</span>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {url}
    </a>
  )
}
