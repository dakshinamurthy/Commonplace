// Fake Instagram "Download your information → Saved, JSON" files, for tests and the e2e fixture.
// The shape follows Instagram's export; every name and link here is made up.

const BASE = 'https://www.instagram.com/'

export function savedItem(author: string, path: string, timestamp: number): unknown {
  return { title: author, string_map_data: { 'Saved on': { href: `${BASE}${path}/`, timestamp } } }
}

export function fakeSaved(items: unknown[]): unknown {
  return { saved_saved_media: items }
}

// A collection is a header entry with its name, followed by the items added to it.
export function fakeCollections(collections: Record<string, string[]>): unknown {
  const entries = Object.entries(collections).flatMap(([name, paths]) => [
    { string_map_data: { Name: { value: name }, 'Creation Time': { timestamp: 1767225600 } } },
    ...paths.map((path) => ({ title: 'someone', string_map_data: { Name: { href: `${BASE}${path}/`, value: 'someone' }, 'Added Time': { timestamp: 1767225600 } } })),
  ])
  return { saved_saved_collections: entries }
}
