import { expect, test } from "vitest";
import {
  clockAt,
  verificationOutcome,
  webhookDeliveryExamples,
} from "../helpers/webhook";

const expectedOutcomes = {
  valid: "Verified",
  malformed_header: "MalformedHeader",
  signature_mismatch: "SignatureMismatch",
  timestamp_outside_tolerance: "TimestampOutsideTolerance",
} as const;

test("the shared file has the 31 examples and each expected result", () => {
  expect(webhookDeliveryExamples).toHaveLength(31);

  const expectedResults = new Set<string>(
    webhookDeliveryExamples.map((example) => example.expect),
  );

  for (const expectedResult of Object.keys(expectedOutcomes)) {
    expect(expectedResults.has(expectedResult), expectedResult).toBe(true);
  }
});

test.each(webhookDeliveryExamples)(
  "gives the expected result for the example $name",
  (example) => {
    const body = new Uint8Array(Buffer.from(example.body_base64, "base64"));

    expect(
      verificationOutcome({
        signatureHeader: example.signature_header,
        body,
        secret: example.secret,
        clock: clockAt(example.now),
      }),
      example.name,
    ).toBe(expectedOutcomes[example.expect]);
  },
);
