import { expect, test } from "vitest";
import {
  clockAt,
  verificationOutcome,
  webhookSigningVectors,
} from "../helpers/webhook";

test("the shared file has the four vectors", () => {
  expect(webhookSigningVectors).toHaveLength(4);
});

test.each(webhookSigningVectors)("verifies the vector $name", (vector) => {
  expect(
    verificationOutcome({
      signatureHeader: vector.signature_header,
      body: vector.body,
      secret: vector.secret,
      clock: clockAt(vector.timestamp),
    }),
  ).toBe("Verified");
});

test.each(webhookSigningVectors)(
  "gives the same result for the text and the bytes of the vector $name",
  (vector) => {
    const bytes = new TextEncoder().encode(vector.body);

    for (const secret of [vector.secret, `${vector.secret}x`]) {
      const verification = {
        signatureHeader: vector.signature_header,
        secret,
        clock: clockAt(vector.timestamp),
      };

      expect(verificationOutcome({ ...verification, body: bytes })).toBe(
        verificationOutcome({ ...verification, body: vector.body }),
      );
    }
  },
);
