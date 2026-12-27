/** A problem reported to the caller as it is. */
export class RequestError extends Error {
  /** @param details more fields for the answer, for an app to act on */
  constructor(readonly status: number, message: string, readonly details: Record<string, unknown> = {}) {
    super(message);
  }
}
