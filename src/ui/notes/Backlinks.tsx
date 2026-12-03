import type { Note } from '../../notes'
import { Icon } from '../Icon'
import { routeHash } from '../routes'

type BacklinksProps = { links: Note[]; backlinks: Note[]; onRemove: (target: Note) => void }

// Wireframe 2, "Links and backlinks": links this note made (with remove) and the notes that link
// to it. Both come from the one stored link, so removing it removes both views (D-10).
export function Backlinks({ links, backlinks, onRemove }: BacklinksProps) {
  return (
    <section className="box" aria-labelledby="links-heading">
      <div className="label" id="links-heading">
        Links and backlinks
      </div>
      {links.length === 0 && backlinks.length === 0 && <p className="hint">No links yet</p>}
      <ul className="related">
        {links.map((note) => (
          <li key={`to-${note.id}`}>
            → <a href={routeHash({ screen: 'note', id: note.id })}>{note.title}</a>{' '}
            <button type="button" className="icon-button" onClick={() => onRemove(note)} aria-label={`Remove link to ${note.title}`} title="Remove link">
              <Icon name="unlink" />
            </button>
          </li>
        ))}
        {backlinks.map((note) => (
          <li key={`from-${note.id}`}>
            ← linked from <a href={routeHash({ screen: 'note', id: note.id })}>{note.title}</a>
          </li>
        ))}
      </ul>
    </section>
  )
}
