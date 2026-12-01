// The public face of `search`: everything outside this folder imports from here, never from its files.
export { highlightSegments } from './highlight'
export type { Segment } from './highlight'
export { buildSearchIndex } from './noteIndex'
export type { SearchHit, SearchIndex } from './noteIndex'
