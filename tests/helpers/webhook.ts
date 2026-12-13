import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  verifyWebhook,
  type WebhookVerification,
} from "../../src/verify-webhook";

import {
  WebhookVerificationError,
  type WebhookVerificationReason,
} from "../../src/webhook-verification-error";

import { repositoryRoot } from "./commands";

export type WebhookSigningVector = {
  readonly name: string;
  readonly secret: string;
  readonly timestamp: number;
  readonly body: string;
  readonly signature_header: string;
};

// The same bytes as the backend's celeris/testdata/webhook-signing-vectors.json.
export const webhookSigningVectors = JSON.parse(
  readFileSync(
    join(repositoryRoot, "tests/fixtures/webhook-signing-vectors.json"),
    "utf8",
  ),
) as WebhookSigningVector[];

export type WebhookDeliveryExample = {
  readonly name: string;
  readonly secret: string;
  readonly signature_header: string;
  readonly body_base64: string;
  readonly now: number;
  readonly expect:
    | "valid"
    | "malformed_header"
    | "signature_mismatch"
    | "timestamp_outside_tolerance";
};

// The same bytes as celeris-sdk-specs/webhook-examples/webhook-delivery-examples.json.
export const webhookDeliveryExamples = JSON.parse(
  readFileSync(
    join(repositoryRoot, "tests/fixtures/webhook-delivery-examples.json"),
    "utf8",
  ),
) as WebhookDeliveryExample[];

export const webhookSecret = "whsec_synthetic0123456789abcdefghij";

export const webhookBody = '{"events":[{"id":"evt_1","type":"test"}]}';

export const webhookTimestamp = 1_700_000_000;

// Node's own HMAC, a path that does not go through the function under test.
export function signWebhook(
  secret: string,
  timestamp: string,
  body: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
} // end function signWebhook

export function clockAt(seconds: number): () => number {
  return () => seconds * 1000;
} // end function clockAt

export function verificationOutcome(
  verification: WebhookVerification,
): WebhookVerificationReason | "Verified" {
  try {
    verifyWebhook(verification);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      return error.reason;
    }

    throw error;
  }

  return "Verified";
} // end function verificationOutcome
