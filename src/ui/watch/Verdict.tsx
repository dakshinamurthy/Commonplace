import type { Classification, Segment } from '../../rules'
import { SafeLink } from '../SafeLink'

// The verdict box and, apart from it, the claim list (R-012, R-013). The reason comes from the
// rules as text and URL segments; a URL is a link only if `SafeLink` (`safeHttpUrl`) accepts it (M-7).
export function Verdict({ result }: { result: Classification }) {
  const range = result.segment ? ` · ${result.segment.start}–${result.segment.end}` : ''
  return (
    <div>
      <section className="box" aria-label="Verdict">
        <p className="verdict">
          {result.verdict}
          {range}
        </p>
        <p>{result.reason.map(showSegment)}</p>
        <p className="hint">
          Goal: {result.goal} · Reviewed: {result.reviewed}
        </p>
      </section>
      <section className="box" aria-label="Claim support">
        <div className="label">Claim support</div>
        {result.claims.length === 0 && <p className="hint">No claims entered</p>}
        <ul className="claims">
          {result.claims.map((claim, index) => (
            <li key={index}>
              {claim.text} · {claim.timestamp} · {claim.status}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function showSegment(segment: Segment, index: number) {
  if (segment.kind === 'url') return <SafeLink key={index} url={segment.url} />
  return <span key={index}>{segment.text}</span>
}
