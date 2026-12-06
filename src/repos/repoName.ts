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

export function repoId({ owner, name }: RepoName): string {
  return `${owner}/${name}`
}
