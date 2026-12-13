import { expect, test } from "vitest";
import {
  clockAt,
  signWebhook,
  verificationOutcome,
  webhookBody,
  webhookSecret,
  webhookTimestamp,
} from "../helpers/webhook";

const signature = signWebhook(
  webhookSecret,
  String(webhookTimestamp),
  webhookBody,
);

const otherSignature = signWebhook(
  webhookSecret,
  String(webhookTimestamp),
  "{}",
);

const verification = {
  signatureHeader: `t=${webhookTimestamp},v1=${signature}`,
  body: webhookBody,
  secret: webhookSecret,
  clock: clockAt(webhookTimestamp),
};

test("verifies a delivery that is signed with the secret", () => {
  expect(verificationOutcome(verification)).toBe("Verified");
});

test("refuses a wrong secret", () => {
  expect(
    verificationOutcome({ ...verification, secret: `${webhookSecret}x` }),
  ).toBe("SignatureMismatch");
});

test("refuses a body with one changed byte", () => {
  const body = new TextEncoder().encode(webhookBody);
  body[2] = body[2]! ^ 1;

  expect(verificationOutcome({ ...verification, body })).toBe(
    "SignatureMismatch",
  );
});

test("refuses a changed t with the same v1", () => {
  expect(
    verificationOutcome({
      ...verification,
      signatureHeader: `t=${webhookTimestamp + 1},v1=${signature}`,
      clock: clockAt(webhookTimestamp + 1),
    }),
  ).toBe("SignatureMismatch");
});

test.each([
  {
    name: "before the known items",
    header: `v0=a,v2=b,foo=bar,t=${webhookTimestamp},v1=${signature}`,
  },
  {
    name: "between the known items",
    header: `t=${webhookTimestamp},v0=a,v2=b,foo=bar,v1=${signature}`,
  },
  {
    name: "after the known items",
    header: `t=${webhookTimestamp},v1=${signature},v0=a,v2=b,foo=bar`,
  },
  {
    name: "with empty or odd values",
    header: `v0=,t=${webhookTimestamp},foo==x=,v1=${signature},v2=XYZ`,
  },
])("ignores items with other keys $name", ({ header }) => {
  expect(
    verificationOutcome({ ...verification, signatureHeader: header }),
  ).toBe("Verified");
});

test.each([
  { name: "first", signatures: [signature, otherSignature, otherSignature] },
  {
    name: "in the middle",
    signatures: [otherSignature, signature, otherSignature],
  },
  { name: "last", signatures: [otherSignature, otherSignature, signature] },
])("verifies when the matching v1 is $name of several", ({ signatures }) => {
  const items = signatures.map((value) => `v1=${value}`).join(",");

  expect(
    verificationOutcome({
      ...verification,
      signatureHeader: `t=${webhookTimestamp},${items}`,
    }),
  ).toBe("Verified");
});

test("refuses several v1 items when none matches", () => {
  expect(
    verificationOutcome({
      ...verification,
      signatureHeader: `t=${webhookTimestamp},v1=${otherSignature},v1=${"0".repeat(64)}`,
    }),
  ).toBe("SignatureMismatch");
});

test("signs a t with leading zeros as it is sent", () => {
  const sentTimestamp = `000${webhookTimestamp}`;

  expect(
    verificationOutcome({
      ...verification,
      signatureHeader: `t=${sentTimestamp},v1=${signWebhook(webhookSecret, sentTimestamp, webhookBody)}`,
    }),
  ).toBe("Verified");

  expect(
    verificationOutcome({
      ...verification,
      signatureHeader: `t=${sentTimestamp},v1=${signature}`,
    }),
  ).toBe("SignatureMismatch");
});

test.each([
  { name: "text", body: "" },
  { name: "bytes", body: new Uint8Array() },
])("verifies an empty body as $name", ({ body }) => {
  const emptyBodySignature = signWebhook(
    webhookSecret,
    String(webhookTimestamp),
    "",
  );

  expect(
    verificationOutcome({
      ...verification,
      signatureHeader: `t=${webhookTimestamp},v1=${emptyBodySignature}`,
      body,
    }),
  ).toBe("Verified");
});
