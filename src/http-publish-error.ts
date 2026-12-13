export type HttpPublishRefusal = {
  readonly status: number;
  readonly serverMessage: string | undefined;
  readonly retryAfterSeconds: number | undefined;
};

// The server's text stays in serverMessage and out of the error message, so
// the message holds nothing the server sent.
export class HttpPublishError extends Error {
  readonly code = "HttpPublish";
  readonly status: number;
  readonly serverMessage: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(refusal: HttpPublishRefusal) {
    super("The server refused the HTTP publish.");
    this.name = "HttpPublishError";
    this.status = refusal.status;
    this.serverMessage = refusal.serverMessage;
    this.retryAfterSeconds = refusal.retryAfterSeconds;
  } // end constructor
} // end class HttpPublishError
