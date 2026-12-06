import { type ClassificationRead, classifyDraft, readClassifications } from '../notes'
import { logFailure } from './logFailure'

// How a screenshot ended: a draft in the inbox, ignored (no text, or Claude found it unsafe), or
// gone because the user discarded it or deleted everything while it was read (R-009, R-012).
export type ReadingOutcome = { status: 'draft' } | { status: 'ignored'; reason: 'no-text' | 'unsafe' } | { status: 'gone' }

// Upload and Sync poll every 2 s, and only while a draft is waiting or classifying (D-9, D-35).
export const POLL_MS = 2000

const BUSY: ReadonlyArray<ClassificationRead> = ['waiting', 'classifying']

// Asks the store to classify the draft and waits for Claude's answer. A full queue is asked again
// after a wait, so the draft is not left unclassified. Never rejects: a refused request is logged
// and the draft stays in the inbox, where Retry can ask again. `onQueued` is called once, when the
// store has the draft (or refused it), so a list can show it waiting while another runs (D-5).
export async function classifyAndWait(draftId: string, everyMs: number, onQueued: () => void = () => undefined): Promise<ReadingOutcome> {
  try {
    let started = await classifyDraft(draftId)
    while (started.full) {
      await pause(everyMs)
      started = await classifyDraft(draftId)
    }
    onQueued()
    return outcomeOf(await settled(draftId, started.classification, everyMs))
  } catch (failure) {
    logFailure('Could not ask Claude to classify the screenshot.', failure)
    onQueued()
    return { status: 'draft' }
  }
}

// Only queues it, without waiting: for drafts nobody is watching, such as OCR orphans.
export async function classifyScreenshot(draftId: string): Promise<void> {
  try {
    await classifyDraft(draftId)
  } catch (failure) {
    logFailure('Could not ask Claude to classify the screenshot.', failure)
  }
}

async function settled(draftId: string, first: ClassificationRead, everyMs: number): Promise<ClassificationRead> {
  let classification = first
  while (BUSY.includes(classification)) {
    await pause(everyMs)
    classification = (await readClassifications([draftId]))[draftId] ?? 'missing'
  }
  return classification
}

function outcomeOf(classification: ClassificationRead): ReadingOutcome {
  if (classification === 'ignored') return { status: 'ignored', reason: 'unsafe' }
  if (classification === 'missing') return { status: 'gone' }
  return { status: 'draft' }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
