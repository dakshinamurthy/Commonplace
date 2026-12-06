import type { ClassificationRead, Draft } from '../../notes'

type PollOptions = {
  read: (ids: string[]) => Promise<Record<string, ClassificationRead>>
  onSettled: () => void
  everyMs: number
}

const BUSY: ReadonlyArray<ClassificationRead | undefined> = ['waiting', 'classifying']

// While any draft is waiting or classifying, reads just those drafts' classifications every
// `everyMs`, and calls `onSettled` once one has moved on, so the full drafts are read again only
// then (D-35). Nothing runs when no draft is busy. Returns the stop function.
export function pollClassifications(drafts: Draft[], { read, onSettled, everyMs }: PollOptions): () => void {
  const busy = drafts.filter((draft) => BUSY.includes(draft.classification)).map((draft) => draft.id)
  if (busy.length === 0) return () => undefined
  let stopped = false
  let timer = setTimeout(tick, everyMs)

  async function tick(): Promise<void> {
    const found = await read(busy)
    if (stopped) return
    if (busy.some((id) => !BUSY.includes(found[id]))) return onSettled()
    timer = setTimeout(tick, everyMs)
  }

  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
