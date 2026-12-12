export type WebhookVerificationReason =
  "MalformedHeader" | "SignatureMismatch" | "TimestampOutsideTolerance";

const messages: Record<WebhookVerificationReason, string> = {
  MalformedHeader: "The webhook signature header is malformed.",
  SignatureMismatch: "The webhook signature does not match.",
  TimestampOutsideTolerance: "The webhook timestamp is outside the tolerance.",
};

// The message is fixed for each reason, so it holds nothing that the sender
// or the caller gave.
export class WebhookVerificationError extends Error {
  readonly code = "WebhookVerification";
  readonly reason: WebhookVerificationReason;

  constructor(reason: WebhookVerificationReason) {
    super(messages[reason]);
    this.name = "WebhookVerificationError";
    this.reason = reason;
  } // end constructor
} // end class WebhookVerificationError
