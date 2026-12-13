import { expect, test } from "vitest";
import {
  clockAt,
  signWebhook,
  verificationOutcome,
  webhookBody,
  webhookSecret,
  webhookTimestamp,
} from "../helpers/webhook";

const verification = {
  signatureHeader: `t=${webhookTimestamp},v1=${signWebhook(webhookSecret, String(webhookTimestamp), webhookBody)}`,
  body: webhookBody,
  secret: webhookSecret,
};

test.each([
  { offsetSeconds: 300, expected: "Verified" },
  { offsetSeconds: 301, expected: "TimestampOutsideTolerance" },
  { offsetSeconds: -300, expected: "Verified" },
  { offsetSeconds: -301, expected: "TimestampOutsideTolerance" },
])(
  "with the default tolerance, now = t + $offsetSeconds s is $expected",
  ({ offsetSeconds, expected }) => {
    expect(
      verificationOutcome({
        ...verification,
        clock: clockAt(webhookTimestamp + offsetSeconds),
      }),
    ).toBe(expected);
  },
);

test.each([
  { offsetSeconds: 60, expected: "Verified" },
  { offsetSeconds: -60, expected: "Verified" },
  { offsetSeconds: 61, expected: "TimestampOutsideTolerance" },
  { offsetSeconds: -61, expected: "TimestampOutsideTolerance" },
])(
  "a tolerance of 60 s replaces the default: now = t + $offsetSeconds s is $expected",
  ({ offsetSeconds, expected }) => {
    expect(
      verificationOutcome({
        ...verification,
        toleranceSeconds: 60,
        clock: clockAt(webhookTimestamp + offsetSeconds),
      }),
    ).toBe(expected);
  },
);

test.each([
  {
    name: "the start of the same second",
    milliseconds: 0,
    expected: "Verified",
  },
  {
    name: "the end of the same second",
    milliseconds: 999,
    expected: "Verified",
  },
  {
    name: "the next second",
    milliseconds: 1000,
    expected: "TimestampOutsideTolerance",
  },
  {
    name: "the second before",
    milliseconds: -1,
    expected: "TimestampOutsideTolerance",
  },
])("a tolerance of 0 at $name is $expected", ({ milliseconds, expected }) => {
  expect(
    verificationOutcome({
      ...verification,
      toleranceSeconds: 0,
      clock: () => webhookTimestamp * 1000 + milliseconds,
    }),
  ).toBe(expected);
});

test("checks the signature before the time", () => {
  expect(
    verificationOutcome({
      ...verification,
      secret: `${webhookSecret}x`,
      clock: clockAt(webhookTimestamp + 3600),
    }),
  ).toBe("SignatureMismatch");
});
