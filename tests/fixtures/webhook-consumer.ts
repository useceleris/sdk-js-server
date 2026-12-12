import { verifyWebhook, WebhookVerificationError } from "@useceleris/server";

// The "empty object body" vector of webhook-signing-vectors.json.
const delivery = {
  signatureHeader:
    "t=1700000000,v1=dfc95539863079e4468243125221e2b4eb75504f7057e3e7326584a28b99e429",
  body: "{}",
  secret: "whsec_0123456789abcdefghijklmnopqrstuv",
  clock: () => 1_700_000_000_000,
};

function readOutcome(body: string): string {
  try {
    verifyWebhook({ ...delivery, body });
  } catch (error) {
    return error instanceof WebhookVerificationError
      ? error.reason
      : String(error);
  }

  return "Verified";
} // end function readOutcome

console.log(
  JSON.stringify({
    vector: readOutcome(delivery.body),
    changedBody: readOutcome("{ }"),
  }),
);
