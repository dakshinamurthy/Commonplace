import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Repo } from '../../repos/api'
import { RepoCard } from './Repos'

const repo: Repo = { id: 'octo-labs/httpkit', pulledAt: new Date().toISOString(), sizeBytes: 2048, status: 'ready', chunks: 12, error: null }
const card = (changes: Partial<Repo>) => renderToStaticMarkup(<RepoCard repo={{ ...repo, ...changes }} />)

// TC-047 (GD-016, GD-017): the card's indexing, ready and failed states.
describe('RepoCard', () => {
  it('shows Indexing… with Ask disabled, its name saying why', () => {
    const html = card({ status: 'indexing', chunks: 0 })
    expect(html).toContain('Indexing…')
    expect(html).toContain('disabled="">Ask (after indexing)</button>')
    expect(html).not.toContain('role="alert"')
  })

  it('shows the size and chunk count when ready', () => {
    const html = card({})
    expect(html).toContain('Pulled just now · under 1 MB · 12 chunks')
    expect(html).toMatch(/<button type="button" class="primary"[^>]*>Ask<\/button>/)
  })

  it.each([
    ['fts-unavailable', "Search isn&#x27;t available: Commonplace couldn&#x27;t load DuckDB&#x27;s full-text search. Connect to the internet and press Refresh."],
    ['interrupted', 'Indexing stopped. Press Refresh.'],
    ['failed', 'Couldn&#x27;t index this repo. Press Refresh to try again.'],
  ])('says why indexing failed (%s), with Ask disabled', (error, message) => {
    const html = card({ status: 'failed', error })
    expect(html).toContain(`<p role="alert">${message}</p>`)
    expect(html).toContain('disabled="">Ask (after Refresh)</button>')
  })
})
