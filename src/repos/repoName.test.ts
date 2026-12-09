import { describe, expect, it } from 'vitest'
import { parseRepoName, repoFromUrl } from './repoName'

describe('parseRepoName', () => {
  it.each([
    ['octo-labs/httpkit', 'octo-labs/httpkit'],
    ['  Octo-Labs/HttpKit  ', 'octo-labs/httpkit'],
    ['https://github.com/vitejs/vite', 'vitejs/vite'],
    ['github.com/vitejs/vite.git', 'vitejs/vite'],
    ['https://www.github.com/sindresorhus/ky/', 'sindresorhus/ky'],
    ['owner/name.with_dots-and_underscores', 'owner/name.with_dots-and_underscores'],
  ])('reads %s as %s', (input, id) => {
    const repo = parseRepoName(input)
    expect(repo && `${repo.owner}/${repo.name}`).toBe(id)
  })

  // Each becomes a folder path or a clone URL, so anything off GitHub's own rules never passes.
  it.each([
    'not a repo',
    'owner',
    'owner/name/tree/main',
    'owner/..',
    'owner/.',
    '../etc/passwd',
    '-owner/name',
    'own--er/name',
    'https://gitlab.com/owner/name',
    'owner/na me',
    '',
    // TC-051 (security F-9): names that read as options, paths or encodings.
    '-x/-y',
    '..git',
    'a/...',
    'a/.git',
    'a/b?x',
    '%2e%2e/x',
  ])('refuses %j', (input) => {
    expect(parseRepoName(input)).toBeUndefined()
  })
})

describe('repoFromUrl', () => {
  it.each([
    ['https://github.com/openai/symphony', 'openai/symphony'],
    ['https://github.com/openai/symphony/', 'openai/symphony'],
    ['http://www.github.com/OpenAI/Symphony.git', 'openai/symphony'],
    ['https://github.com/openai/symphony?tab=readme-ov-file#install', 'openai/symphony'],
  ])('reads %s as %s', (input, id) => {
    const repo = repoFromUrl(input)
    expect(repo && `${repo.owner}/${repo.name}`).toBe(id)
  })

  it.each([
    'openai/symphony', // a name, not a link
    'https://github.com/openai',
    'https://github.com/openai/symphony/blob/main/README.md',
    'https://github.com/openai/symphony/issues/3',
    'https://github.com/features/actions',
    'https://github.com/orgs/openai',
    'https://gist.github.com/someone/abc123',
    'https://gitlab.com/owner/name',
    'https://example.com/openai/symphony',
    'ftp://github.com/openai/symphony',
  ])('does not read %j as a repo', (input) => {
    expect(repoFromUrl(input)).toBeUndefined()
  })
})
