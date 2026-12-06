import type { Skipped } from '../folder'

// What one Sync has found so far (D-5): the count is known at once; ignored files arrive as each
// image's classification settles. The name is the user's one way to find an ignored file again
// (D-33, security F-5); the file itself stays in its folder.
export type IgnoredFile = { name: string; reason: 'no-text' | 'unsafe' }
export type SyncSoFar = { folder: string; count: number; ignored: IgnoredFile[]; notRead: Skipped[] }
export type SyncMessage = { kind: 'status' | 'alert'; text: string }

const IGNORED_REASON = { 'no-text': 'no text found', unsafe: 'looks unsafe' }

export function syncSummary({ folder, count, ignored, notRead }: SyncSoFar): SyncMessage {
  const parts = [count === 0 ? `Nothing new in ${folder}.` : `Added ${count} new ${count === 1 ? 'item' : 'items'} from ${folder}.`]
  if (ignored.length > 0) parts.push(`Ignored: ${ignored.map((file) => `${file.name}: ${IGNORED_REASON[file.reason]}`).join('; ')}.`)
  if (notRead.length > 0) parts.push(`Not read: ${notRead.map((file) => `${file.name}: ${file.reason}`).join(' ')}`)
  const anythingLeftOut = ignored.length > 0 || notRead.length > 0
  return { kind: anythingLeftOut ? 'alert' : 'status', text: parts.join(' ') }
}
