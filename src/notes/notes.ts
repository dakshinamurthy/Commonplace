import { getDb } from './db'
import type { Attachment, Note } from './types'

export async function getNote(id: string): Promise<Note | undefined> {
  return (await getDb()).get('notes', id)
}

export async function getAttachment(id: string): Promise<Attachment | undefined> {
  return (await getDb()).get('attachments', id)
}

export async function countNotes(): Promise<number> {
  return (await getDb()).count('notes')
}
