// Every call the app makes goes to Commonplace's own local helpers (the store, recipes, repos). When
// none answers, the browser rejects with a bare TypeError ("Failed to fetch"), which tells the user
// nothing (2026-12-07 feedback). This says what happened and what to do instead.

export const UNREACHABLE = "Couldn't reach Commonplace. Make sure it's still running, then try again."

// Thrown in place of the browser's network TypeError, so callers can tell "nothing answered" apart
// from a refusal the helper sent.
export class Unreachable extends Error {
  constructor() {
    super(UNREACHABLE)
    this.name = 'Unreachable'
  }
}

export async function fetchLocal(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (failure) {
    // fetch rejects with a TypeError only when no response came; an abort is a DOMException and passes on.
    if (failure instanceof TypeError) throw new Unreachable()
    throw failure
  }
}
