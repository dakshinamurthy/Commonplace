import { type Claude, ClaudeFailure, type ClaudeOptions } from './claude.ts'
import { askClassifier, type ClassifyAnswer } from './classifyAnswer.ts'
import type { ClassifyQueue } from './classifyQueue.ts'
import type { Store, Tx } from './database.ts'
import { type Classification, dropDraft, readDraftById } from './draftsStore.ts'
import { Reply, RequestError } from './requestError.ts'

// Classifying one screenshot draft (technical-design.md D-1, D-15, D-31): queue it, run it, and
// write the answer. Only this module writes a draft's classification.

// A draft may be queued when it has never been classified, or failed and is tried again.
const CAN_START: Array<Classification | undefined> = [undefined, 'not-classified']

// POST /drafts/:id/classify. The text sent is the draft's stored text, never a request's (D-31).
export async function startClassifying(store: Store, queue: ClassifyQueue, id: string): Promise<Reply> {
  const draft = await readDraftById(store, id)
  if (!draft) throw new RequestError(404, 'This draft no longer exists.')
  if (draft.source !== 'screenshot') throw new RequestError(400, 'Only a screenshot is classified.')
  if (draft.ocrStatus === 'pending' || !CAN_START.includes(draft.classification)) throw new RequestError(409, 'This draft is not ready to classify.')
  if (draft.ocrText.trim() === '') return settleAt(store, id, 'not-classified')
  // A paused queue answers at once rather than letting drafts pile up behind a failing Claude (D-35).
  if (queue.isPaused()) return settleAt(store, id, 'not-classified')
  if (queue.isFull()) return new Reply(200, { classification: null, full: true })
  await setClassification(store, id, 'waiting')
  // The queue can pause or fill during the await above; a refused draft must not stay waiting
  // with no job behind it (review-code.md #1).
  const queued = queue.enqueue(store, id)
  if (queued === 'paused') return settleAt(store, id, 'not-classified')
  if (queued === 'full') {
    await setClassification(store, id, draft.classification)
    return new Reply(200, { classification: null, full: true })
  }
  return new Reply(202, { classification: 'waiting' })
}

async function settleAt(store: Store, id: string, classification: Classification): Promise<Reply> {
  await setClassification(store, id, classification)
  return new Reply(200, { classification })
}

// undefined puts back a draft that was never classified (NULL), when a full queue refuses it.
function setClassification(store: Store, id: string, classification: Classification | undefined): Promise<void> {
  return store.transaction((tx) => tx.run('UPDATE draft SET classification = $2 WHERE id = $1', [id, classification ?? null]))
}

// One queued classification. `cancelled` is set by Keep, Discard, Delete all or stop: its answer
// is then dropped, whatever the draft's state (D-26).
// `token` is fresh per job: only the job that claimed a draft may write its answer (D-31, F-7).
export type ClassifyJob = { store: Store; id: string; cancelled: boolean; token: string }

// Draft id → token of the job that claimed it. A row reading `classifying` with no claim here (a
// forged row, or a run before a restart) never takes an answer.
const claims = new Map<string, string>()

// How a run ended, for the queue: `ignored` drafts are remembered (D-16), `failed` runs (Claude gave
// no answer) count toward pausing the queue (D-35), and `answered` resets that count.
export type RunOutcome = 'answered' | 'failed' | 'ignored' | 'skipped'

// The queue's job: claim the waiting draft, ask Claude about its stored text, write the answer.
export async function classifyNow(job: ClassifyJob, claude: Claude, options: ClaudeOptions): Promise<RunOutcome> {
  const { store, id, token } = job
  if (job.cancelled) return 'skipped'
  const text = await claimWaiting(store, id, token)
  if (text === undefined) return 'skipped'
  let failed = false
  let exitCode: number | null = null
  const answer = await askClassifier(claude, text, options).catch((failure: unknown): ClassifyAnswer => {
    failed = true
    if (failure instanceof ClaudeFailure) exitCode = failure.exitCode
    // Any other error is a run that gave no answer too; its message is not logged, as it may hold the text.
    return { classification: 'not-classified', prompts: [], reason: failure instanceof ClaudeFailure ? failure.reason : 'exit' }
  })
  // A reason code, exit code and the draft id only: never the text, the answer or Claude's stderr (D-32, F-9).
  if (job.cancelled) {
    releaseClaim(id, token)
    return 'skipped'
  }
  if (answer.reason) console.error('Not classified:', answer.reason, 'exit code', exitCode, 'draft', id)
  if (await applyClassification(store, id, answer, token)) return 'ignored'
  return failed ? 'failed' : 'answered'
}

// The queue paused (D-35): a draft still waiting is not classified, with Retry.
export function failWaiting(store: Store, id: string): Promise<void> {
  return store.transaction((tx) => tx.run("UPDATE draft SET classification = 'not-classified' WHERE id = $1 AND classification = 'waiting'", [id]))
}

// The draft's text, once it is marked classifying and claimed for `token`; nothing when it is gone
// or no longer waiting.
export function claimWaiting(store: Store, id: string, token: string): Promise<string | undefined> {
  return store.transaction(async (tx) => {
    const row = await tx.first("SELECT ocr_text FROM draft WHERE id = $1 AND classification = 'waiting'", [id])
    if (!row) return undefined
    await tx.run("UPDATE draft SET classification = 'classifying' WHERE id = $1", [id])
    claims.set(id, token)
    return String(row.ocr_text)
  })
}

function releaseClaim(id: string, token: string): void {
  if (claims.get(id) === token) claims.delete(id)
}

// Written only when id, job token and `classifying` all match, so a late, stale or forged answer
// cannot revive or overwrite a draft (D-31). Says whether the draft was dropped as ignored.
export function applyClassification(store: Store, id: string, answer: ClassifyAnswer, token: string): Promise<boolean> {
  if (claims.get(id) !== token) return Promise.resolve(false)
  releaseClaim(id, token)
  return store.transaction(async (tx) => {
    if (!(await tx.first("SELECT 1 FROM draft WHERE id = $1 AND classification = 'classifying'", [id]))) return false
    if (answer.classification === 'ignored') return dropIgnored(tx, id)
    await tx.run(
      `UPDATE draft SET classification = $2, prompts = from_json($3, '["VARCHAR"]'),
        title = coalesce($4, title), tags = coalesce(from_json($5, '["VARCHAR"]'), tags) WHERE id = $1`,
      [id, answer.classification, answer.prompts.length > 0 ? JSON.stringify(answer.prompts) : null, answer.title ?? null, answer.tags ? JSON.stringify(answer.tags) : null],
    )
    return false
  })
}

// Text Claude marks unsafe keeps no draft and no image (R-012). The audit line names the draft and
// when, never its text or file, so a false Ignored can still be traced (D-33, security F-5).
// An edit made while it waited does not save it: the user chose "nothing kept" (OQ-9).
async function dropIgnored(tx: Tx, id: string): Promise<true> {
  const row = await tx.first('SELECT attachment_id, source FROM draft WHERE id = $1', [id])
  await dropDraft(tx, id, row?.attachment_id ? String(row.attachment_id) : undefined)
  // eslint-disable-next-line no-console -- D-33: an Ignored is an expected outcome, so it is an audit line, not an error
  console.info('Ignored as unsafe: draft', id, 'source', String(row?.source), 'at', new Date().toISOString())
  return true
}

// At server start, before it listens: a draft left waiting or classifying lost its run with the last
// server, so it is not classified, with Retry (D-10). Says how many drafts it changed.
export function failInterruptedClassification(store: Store): Promise<number> {
  return store.transaction(async (tx) => {
    const row = await tx.first("SELECT count(*) AS interrupted FROM draft WHERE classification IN ('waiting', 'classifying')")
    await tx.run("UPDATE draft SET classification = 'not-classified' WHERE classification IN ('waiting', 'classifying')")
    return Number(row?.interrupted)
  })
}

export type ClassificationRead = Classification | null | 'ignored' | 'missing'

// GET /drafts/classification?ids=: each draft's classification column, never its text (D-35).
// A gone draft is `ignored` when the queue remembers dropping it (D-16), else `missing`: discarded,
// kept, deleted, or ignored before a restart.
export async function readClassifications(store: Store, ids: string[], queue?: Pick<ClassifyQueue, 'wasIgnored'>): Promise<Record<string, ClassificationRead>> {
  const rows = await store.transaction((tx) => tx.rows("SELECT id, classification FROM draft WHERE id IN (SELECT unnest(from_json($1, '[\"VARCHAR\"]')))", [JSON.stringify(ids)]))
  const found = new Map(rows.map((row) => [String(row.id), (row.classification ?? null) as Classification | null]))
  const gone = (id: string) => (queue?.wasIgnored(id) ? 'ignored' : 'missing')
  return Object.fromEntries(ids.map((id) => [id, found.has(id) ? found.get(id)! : gone(id)]))
}
