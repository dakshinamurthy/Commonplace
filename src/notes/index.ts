// The public face of `notes`: everything outside this folder imports from here, never from its files.
export { discardDraft, keepDraft, listDrafts, saveDraft, updateDraftIfExists } from './drafts'
export type { DraftOcrFields, KeepResult } from './drafts'
export { countNotes, getAttachment, getNote, updateNote } from './notes'
export type { UpdateResult } from './notes'
export { safeHttpUrl } from './safeUrl'
export type { Attachment, Draft, Note, NoteEdits } from './types'
