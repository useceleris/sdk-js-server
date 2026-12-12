import { inspect } from "node:util";
import { expect, test } from "vitest";
import {
  verifyWebhook,
  type WebhookVerification,
} from "../../src/verify-webhook";

import {
  clockAt,
  signWebhook,
  webhookBody,
  webhookSecret,
  webhookTimestamp,
} from "../helpers/webhook";

const signature = signWebhook(
  webhookSecret,
  String(webhookTimestamp),
  webhookBody,
);

const verification = {
  signatureHeader: `t=${webhookTimestamp},v1=${signature}`,
  body: webhookBody,
  secret: webhookSecret,
  clock: clockAt(webhookTimestamp),
};

test.each([
  {
    name: "an empty secret",
    change: { secret: "" },
    expected: "Invalid webhook verification. secret: Must not be empty.",
  },
  {
    name: "a secret that is not a string",
    change: { secret: 42 },
    expected: "Invalid webhook verification. secret: ",
  },
  {
    name: "a negative tolerance",
    change: { toleranceSeconds: -1 },
    expected:
      "Invalid webhook verification. toleranceSeconds: Must be 0 or more.",
  },
  {
    name: "a fractional tolerance",
    change: { toleranceSeconds: 1.5 },
    expected:
      "Invalid webhook verification. toleranceSeconds: Must be a whole number.",
  },
  {
    name: "a tolerance that is not a number",
    change: { toleranceSeconds: Number.NaN },
    expected:
      "Invalid webhook verification. toleranceSeconds: Must be a whole number.",
  },
  {
    name: "a tolerance as text",
    change: { toleranceSeconds: "300" },
    expected:
      "Invalid webhook verification. toleranceSeconds: Must be a whole number.",
  },
  {
    name: "a header that is not a string",
    change: { signatureHeader: undefined },
    expected:
      "Invalid webhook verification. signatureHeader: Must be a string.",
  },
  {
    name: "a body that is not a string or bytes",
    change: { body: [1, 2, 3] },
    expected:
      "Invalid webhook verification. body: Must be a string or a Uint8Array.",
  },
  {
    name: "a clock that is not a function",
    change: { clock: 1_700_000_000_000 },
    expected: "Invalid webhook verification. clock: Must be a function.",
  },
  {
    name: "an unknown option",
    change: { tolerance: 60 },
    expected: "Invalid webhook verification. Contains an unsupported key.",
  },
])("refuses $name and names the field", ({ change, expected }) => {
  const verify = () =>
    verifyWebhook({
      ...verification,
      ...change,
    } as unknown as WebhookVerification);

  expect(verify).toThrow(expected);
  expect(verify).toThrow(expect.objectContaining({ code: "Configuration" }));
});

test.each([
  {
    name: "a malformed header",
    change: {
      signatureHeader: `t=${webhookTimestamp},v1=${signature.toUpperCase()}`,
    },
    reason: "MalformedHeader",
    message: "The webhook signature header is malformed.",
  },
  {
    name: "a signature mismatch",
    change: { body: `${webhookBody} ` },
    reason: "SignatureMismatch",
    message: "The webhook signature does not match.",
  },
  {
    name: "a timestamp outside the tolerance",
    change: { clock: clockAt(1) },
    reason: "TimestampOutsideTolerance",
    message: "The webhook timestamp is outside the tolerance.",
  },
])(
  "the error for $name has a fixed message and holds no secret, header, signature or body",
  ({ change, reason, message }) => {
    const used = { ...verification, ...change };
    let caught: unknown;

    try {
      verifyWebhook(used);
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      name: "WebhookVerificationError",
      code: "WebhookVerification",
      reason,
      message,
    });

    const forms = [
      String(caught),
      JSON.stringify(caught),
      inspect(caught, { depth: Infinity }),
    ];

    for (const form of forms) {
      for (const secretText of [
        webhookSecret,
        used.signatureHeader,
        signature,
        signature.toUpperCase(),
        webhookBody,
      ]) {
        expect(form).not.toContain(secretText);
      }
    }
  },
);
