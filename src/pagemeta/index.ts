// The public face of `pagemeta`: a link's title and summary from the app's own endpoint (ADR 0007).
// It uses nothing else in `src/` (docs/architecture.md).
export { fetchPageMeta } from './fetchPageMeta'
export type { PageMeta } from './fetchPageMeta'
