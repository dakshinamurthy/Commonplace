// A request the store refuses for the caller's fault: answered with this status and reason, not a 500.
export class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// An id taken from the address; a malformed %-escape is the caller's fault.
export function decodedId(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new RequestError(400, 'The address is not valid.')
  }
}

// A handler's answer with a status of its own, such as 202 for queued work (D-36); any other
// value a handler returns is sent with 200.
export class Reply {
  status: number
  body: unknown
  constructor(status: number, body: unknown) {
    this.status = status
    this.body = body
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The ids the app makes are UUIDs (crypto.randomUUID); anything else is refused before it is used (D-25).
export function uuidOf(id: string): string {
  if (!UUID.test(id)) throw new RequestError(400, 'The id is not valid.')
  return id
}
