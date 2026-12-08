// A followed repo is named owner/name, as GitHub names it. The user may paste a github.com URL;
// anything else is refused before git or the disk sees it, since the name becomes a folder path
// and a clone URL.
export interface RepoName {
  owner: string
  name: string
}

// GitHub's own rules: an owner is letters, digits and single hyphens; a repo name is letters,
// digits, '.', '_' and '-'. A name of dots alone ('.', '..', '...') would climb out of the repos
// folder or read as a path, so it never passes (TC-051).
const OWNER = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i
const NAME = /^[\w.-]{1,100}$/
const URL_PREFIX = /^(?:https?:\/\/)?(?:www\.)?github\.com\//i

export function parseRepoName(input: string): RepoName | undefined {
  const path = input.trim().replace(URL_PREFIX, '').replace(/\/+$/, '').replace(/\.git$/i, '')
  const [owner, name, ...rest] = path.split('/')
  if (rest.length > 0 || !owner || !name) return undefined
  if (!OWNER.test(owner) || !NAME.test(name) || /^\.+$/.test(name)) return undefined
  return { owner: owner.toLowerCase(), name: name.toLowerCase() }
}

// GitHub's own pages that sit where an owner would (github.com/features/actions is no repo).
const NOT_OWNERS = new Set(['about', 'apps', 'collections', 'customer-stories', 'enterprise', 'events', 'explore', 'features', 'issues', 'login', 'marketplace', 'new', 'notifications', 'orgs', 'organizations', 'pricing', 'pulls', 'readme', 'security', 'settings', 'site', 'sponsors', 'topics', 'trending'])

// The repo a link points at, when it is a github.com repo's own page: https://github.com/owner/name,
// with or without a trailing slash, .git, query or #anchor. A link into a repo (a file, an issue)
// is a page about the repo, not the repo, so it stays a link. Used to send repo links to Follow
// (2026-12-07 feedback) instead of saving them as link notes.
export function repoFromUrl(link: string): RepoName | undefined {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return undefined // not a URL at all, so not a repo link
  }
  if (!/^https?:$/.test(url.protocol) || !/^(www\.)?github\.com$/i.test(url.hostname)) return undefined
  const owner = url.pathname.split('/')[1] ?? ''
  if (NOT_OWNERS.has(owner.toLowerCase())) return undefined
  return parseRepoName(url.pathname.slice(1))
}

export function repoId({ owner, name }: RepoName): string {
  return `${owner}/${name}`
}
