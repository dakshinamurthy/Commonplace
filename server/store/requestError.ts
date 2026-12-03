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
