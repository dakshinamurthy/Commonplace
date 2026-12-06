import { describe, expect, it } from 'vitest'
import { parseRepoName } from './repoName'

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
