/** An answer for the visitor, with its HTTP status */
export class RequestError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409 | 413 | 416, message: string) {
    super(message);
  }
}
