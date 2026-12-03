import type { Note } from '../../notes'
import { Icon } from '../Icon'
import type { Suggestion } from '../../related'
import { routeHash } from '../routes'

type RelatedProps = {
  suggestions: Suggestion[]
  onAdd: (suggestion: Suggestion) => void
  onDismiss: (note: Note) => void
}

// Wireframe 2, "Related": each suggested note with the reason it was suggested. Titles are
// untrusted, so they are text inside a link to the note, never markup (D-14).
export function Related({ suggestions, onAdd, onDismiss }: RelatedProps) {
  return (
    <section className="box" aria-labelledby="related-heading">
      <div className="label" id="related-heading">
        Related
      </div>
      {suggestions.length === 0 && <p className="hint">No related notes</p>}
      <ul className="related">
        {suggestions.map((suggestion) => (
          <li key={suggestion.note.id}>
            <a href={routeHash({ screen: 'note', id: suggestion.note.id })}>{suggestion.note.title}</a>{' '}
            <span className="hint">· {suggestion.reason}</span>
            <div>
              <button type="button" className="icon-button" onClick={() => onAdd(suggestion)} aria-label={`Add link to ${suggestion.note.title}`} title="Add link">
                <Icon name="linkPlus" />
              </button>
              <button type="button" className="icon-button" onClick={() => onDismiss(suggestion.note)} aria-label={`Dismiss ${suggestion.note.title}`} title="Dismiss">
                <Icon name="x" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
