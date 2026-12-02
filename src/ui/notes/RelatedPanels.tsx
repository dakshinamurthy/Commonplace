import type { Note } from '../../notes'
import { StorageFull } from '../StorageFull'
import { Backlinks } from './Backlinks'
import { Related } from './Related'
import { useRelated } from './useRelated'

// The Related and Links-and-backlinks cards under a note (wireframe 2).
export function RelatedPanels({ note }: { note: Note }) {
  const { state, suggestions, storageFull, add, remove, dismiss } = useRelated(note)
  if (state.status === 'loading') return null
  if (state.status === 'error') return <p role="alert">Could not read related notes.</p>
  return (
    <>
      {storageFull && <StorageFull />}
      <div className="related-row">
        <Related suggestions={suggestions} onAdd={add} onDismiss={dismiss} />
        <Backlinks links={state.links} backlinks={state.backlinks} onRemove={remove} />
      </div>
    </>
  )
}
