// The public face of `capture`: everything outside this folder imports from here.
export { addImage } from './addImage'
export type { AddImageResult } from './addImage'
export { detectUrls, findUrls } from './detectUrls'
export type { FoundUrl } from './detectUrls'
export { discardDraft } from './discardDraft'
export { failInterruptedOcr } from './failInterruptedOcr'
export { cancelAllOcr } from './sharedQueue'
