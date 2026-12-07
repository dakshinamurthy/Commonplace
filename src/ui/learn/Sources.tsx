import { useState } from 'react'
import type { Claim, SourceRef } from '../../learn/api'
import { routeHash } from '../routes'

// Citations as a Sources list under each block (prototype v2, the user's Q2 choice). Every sentence
// shown cites a note (the server drops the rest); text is rendered as text, never markup.

const UUID = /^[0-9a-f-]{36}$/i

export function Claims({ claims }: { claims: Claim[] }) {
  return <p>{claims.map((claim) => claim.text).join(' ')}</p>
}

// The notes under one block, each opening the note.
export function SourcesList({ sources, label = 'Sources' }: { sources: SourceRef[]; label?: string }) {
  return (
    <div className="learn-sources">
      <b>{label}</b>
      <ol>
        {sources.map((source) => (
          <li key={source.id}>
            <SourceLink source={source} /> <span className="hint">· {source.source}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function SourceLink({ source }: { source: SourceRef }) {
  if (source.source === 'deleted' || !UUID.test(source.id)) return <span>{source.title}</span>
  return <a href={routeHash({ screen: 'note', id: source.id })}>{source.title}</a>
}

// The notes a block cites, picked from a course or deck's full list.
export function citedSources(claims: { notes: string[] }[], all: SourceRef[]): SourceRef[] {
  const ids = new Set(claims.flatMap((claim) => claim.notes))
  return all.filter((source) => ids.has(source.id))
}

// A course or deck's notes, on demand (prototype v2: "Sources as an on-demand button").
export function SourcesButton({ sources }: { sources: SourceRef[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide sources' : `Sources (${sources.length})`}
      </button>
      {open && (
        <div className="learn-source-panel">
          <SourcesList sources={sources} label="Built only from these notes" />
        </div>
      )}
    </>
  )
}
