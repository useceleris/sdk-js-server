import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { z } from "zod";
import { signingSecretSchema } from "./claims";
import { ConfigurationError } from "./configuration-error";
import { DEFAULT_WEBHOOK_TOLERANCE_SECONDS } from "./constants";
import { describeParseError } from "./parse-error";
import { signerOptionsSchema } from "./signer";
import { readClockTimestamp } from "./validation";
import { WebhookVerificationError } from "./webhook-verification-error";

const webhookVerificationSchema = z.strictObject({
  signatureHeader: z.string("Must be a string"),
  body: z.union(
    [z.string(), z.custom<Uint8Array>((value) => value instanceof Uint8Array)],
    "Must be a string or a Uint8Array",
  ),
  secret: signingSecretSchema,
  toleranceSeconds: z
    .int("Must be a whole number")
    .min(0, "Must be 0 or more")
    .default(DEFAULT_WEBHOOK_TOLERANCE_SECONDS),
  clock: signerOptionsSchema.shape.clock,
});

export type WebhookVerification = z.input<typeof webhookVerificationSchema>;

export function verifyWebhook(verification: WebhookVerification): void {
  const parsedVerification = webhookVerificationSchema.safeParse(verification);

  if (!parsedVerification.success) {
    throw new ConfigurationError(
      describeParseError("webhook verification", parsedVerification.error),
    );
  }

  const { signatureHeader, body, secret, toleranceSeconds, clock } =
    parsedVerification.data;

  const timestamps: string[] = [];
  const signatures: string[] = [];

  // White space is not removed: the server sends none, and a header with
  // white space did not come from the server.
  for (const item of signatureHeader.split(",")) {
    const separatorIndex = item.indexOf("=");

    if (separatorIndex === -1) {
      throw new WebhookVerificationError("MalformedHeader");
    }

    const key = item.slice(0, separatorIndex);
    const value = item.slice(separatorIndex + 1);

    if (key === "t") {
      timestamps.push(value);
    } else if (key === "v1") {
      signatures.push(value);
    }
  }

  const timestamp = timestamps[0];

  // At most 15 digits, so the number of seconds is always a safe integer.
  if (
    timestamps.length !== 1 ||
    timestamp === undefined ||
    !/^[0-9]{1,15}$/.test(timestamp) ||
    signatures.length === 0 ||
    signatures.some((signature) => !/^[0-9a-f]{64}$/.test(signature))
  ) {
    throw new WebhookVerificationError("MalformedHeader");
  }

  const encoder = new TextEncoder();

  const expectedSignature = hex.encode(
    hmac
      .create(sha256, encoder.encode(secret))
      .update(encoder.encode(`${timestamp}.`))
      .update(typeof body === "string" ? encoder.encode(body) : body)
      .digest(),
  );

  // Every v1 and every character is compared, so the time taken does not
  // show which v1 matched or how many characters of it are correct.
  let matched = 0;

  for (const signature of signatures) {
    let difference = 0;

    for (let index = 0; index < expectedSignature.length; index += 1) {
      difference |=
        signature.charCodeAt(index) ^ expectedSignature.charCodeAt(index);
    }

    matched |= Number(difference === 0);
  }

  if (matched === 0) {
    throw new WebhookVerificationError("SignatureMismatch");
  }

  const nowSeconds = Math.floor(readClockTimestamp(clock) / 1000);

  // Written so that a value that is not a number is refused.
  if (!(Math.abs(nowSeconds - Number(timestamp)) <= toleranceSeconds)) {
    throw new WebhookVerificationError("TimestampOutsideTolerance");
  }
} // end function verifyWebhook
