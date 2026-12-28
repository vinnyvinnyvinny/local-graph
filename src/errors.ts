/** A problem reported to the caller as it is. */
export class RequestError extends Error {
  /**
   * @param code a fixed name for the problem, for an app to act on
   * @param details more fields for the answer
   */
  constructor(readonly status: number, readonly code: string, message: string, readonly details: Record<string, unknown> = {}) {
    super(message);
  }
}
