// M-14: a caught failure is logged as a static message plus the error's name, never the error
// itself, because its message can hold note text, URLs or file names.
export function logFailure(what: string, error: unknown): void {
  console.error(what, error instanceof Error ? error.name : 'UnknownError')
}
