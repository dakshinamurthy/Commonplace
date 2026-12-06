import { afterEach, describe, expect, it, vi } from 'vitest'
import { askRepo, followRepo, listRepos, refreshRepo } from './api'

// TC-048 (GD-010): the helper's fixed codes become the words the card shows (design API contracts).
const json = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
})

function helperAnswers(status: number, body: object) {
  vi.stubGlobal('fetch', vi.fn(async () => json(status, body)))
}

describe('askRepo', () => {
  it.each([
    [422, 'no-match', 'Nothing in this repo matches those words. Try other words.'],
    [409, 'not-ready', "This repo isn't ready yet. Ask once indexing is done."],
    [409, 'busy', 'A question to this repo is already going.'],
    [502, 'claude', "Claude Code couldn't answer this. Try again, or ask it another way."],
    [503, 'index-busy', 'Repos are open in another Commonplace.'],
  ])('says what %i %s means', async (status, error, message) => {
    helperAnswers(status, { error })
    await expect(askRepo('octo-labs/httpkit', 'How?')).rejects.toThrow(message)
  })
})

// E2E-006 / TC-021: every follow refusal said in words, including T-007's file-count and git-version ones.
describe('followRepo refusals', () => {
  it.each([
    [413, { error: 'too-big', sizeBytes: 300 * 1024 * 1024 }, 'This repo is 300 MB, over the 200 MB limit. Not followed.'],
    [413, { error: 'too-many-files' }, 'This repo has over 100,000 files, over the limit. Not followed.'],
    [503, { error: 'git-old' }, 'Commonplace needs git 2.45.1 or newer. Update git, then restart Commonplace.'],
  ])('says what %i %j means', async (status, body, message) => {
    helperAnswers(status, body)
    await expect(followRepo('octo-labs/httpkit')).rejects.toThrow(message)
  })
})

describe('refreshRepo and listRepos', () => {
  it('says a repo is still indexing', async () => {
    helperAnswers(409, { error: 'indexing' })
    await expect(refreshRepo('octo-labs/httpkit')).rejects.toThrow('Still indexing.')
  })

  it('says repos are open in another Commonplace', async () => {
    helperAnswers(503, { error: 'index-busy' })
    await expect(listRepos()).rejects.toThrow('Repos are open in another Commonplace.')
  })
})
