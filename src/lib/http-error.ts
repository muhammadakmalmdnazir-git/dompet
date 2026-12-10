// An error that knows which HTTP status to send.
// Throw it anywhere in a route: `throw new HttpError(404, "Wallet not found")`.
// The central error handler turns it into a JSON response.
export class HttpError extends Error {
    constructor(
        public readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "HttpError";
    }
}