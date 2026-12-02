import { useId } from 'react'

const MAX_QUERY_LENGTH = 200

type SearchBoxProps = { query: string; onChange: (query: string) => void }

// The search field of the Notes tab (wireframe 2). It is a plain text input; what is typed is only
// ever given to the search index, never shown as markup.
export function SearchBox({ query, onChange }: SearchBoxProps) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>Search notes</label>
      <input
        id={id}
        type="search"
        value={query}
        maxLength={MAX_QUERY_LENGTH}
        placeholder="Titles, text, tags, links"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
