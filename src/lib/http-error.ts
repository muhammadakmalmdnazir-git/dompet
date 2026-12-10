// An error that knows which HTTP status to send.
// Throw it anywhere in a route: `throw new HttpError(404, "Wallet not found")`.
// The optional `code` is a stable, machine-readable name the frontend can switch on
// (messages may change; codes don't): e.g. "INSUFFICIENT_FUNDS", "PIN_LOCKED".
export class HttpError extends Error {
    constructor(
        public readonly status: number,
        message: string,
        public readonly code?: string,
    ) {
        super(message);
        this.name = "HttpError";
    }
}