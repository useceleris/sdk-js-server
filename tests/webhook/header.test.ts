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

test.each([
  { name: "an empty header", header: "" },
  { name: "no t", header: `v1=${signature}` },
  { name: "no v1", header: `t=${webhookTimestamp}` },
  { name: "a t with a letter", header: `t=17000000a0,v1=${signature}` },
  { name: "a t of 16 digits", header: `t=${"1".repeat(16)},v1=${signature}` },
  { name: "an empty t", header: `t=,v1=${signature}` },
  {
    name: "two t items",
    header: `t=${webhookTimestamp},t=${webhookTimestamp},v1=${signature}`,
  },
  {
    name: "a v1 of 63 characters",
    header: `t=${webhookTimestamp},v1=${signature.slice(1)}`,
  },
  {
    name: "a v1 of 65 characters",
    header: `t=${webhookTimestamp},v1=${signature}0`,
  },
  {
    name: "a v1 with uppercase hex",
    header: `t=${webhookTimestamp},v1=${signature.toUpperCase()}`,
  },
  {
    name: "a v1 with a character that is not hex",
    header: `t=${webhookTimestamp},v1=g${signature.slice(1)}`,
  },
  {
    name: "an item with no =",
    header: `t=${webhookTimestamp},v1=${signature},v0`,
  },
  {
    name: "a space after the comma",
    header: `t=${webhookTimestamp}, v1=${signature}`,
  },
  {
    name: "a space before the value",
    header: `t= ${webhookTimestamp},v1=${signature}`,
  },
  {
    name: "a t with a plus sign",
    header: `t=+${webhookTimestamp},v1=${signature}`,
  },
  {
    name: "a t with a minus sign",
    header: `t=-${webhookTimestamp},v1=${signature}`,
  },
  {
    name: "a t with a decimal point",
    header: `t=${webhookTimestamp}.0,v1=${signature}`,
  },
  {
    name: "a t with a trailing line feed",
    header: `t=${webhookTimestamp}\n,v1=${signature}`,
  },
])("refuses $name as a malformed header", ({ header }) => {
  expect(
    verificationOutcome({
      signatureHeader: header,
      body: webhookBody,
      secret: webhookSecret,
      clock: clockAt(webhookTimestamp),
    }),
  ).toBe("MalformedHeader");
});
