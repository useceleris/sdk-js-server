# @useceleris/server — consumer examples

> Every `ts` snippet below is type-checked against the public surface on each `npm run check` (`tests/foundation/examples-drift.test.ts`), and changes in the same commit as any surface change. The signing secret lives only on trusted servers (Node.js, Bun, Deno) — never in a browser or mobile bundle.

## Sign credentials (shipped)

```ts
import { createSigner } from "@useceleris/server";

const signer = createSigner({
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!, // never client_secret
});

// Least privilege: one channel, explicit segment permissions.
const credentials = signer.sign({
  channels: { kind: "restricted", references: ["room-42"] },
  permissions: {
    kind: "restricted",
    segments: [{ segmentId: "chat", read: true, write: true }],
  },
  reference: "user-8317", // your app's identity reference (no colons)
  replay: { lookbackMs: 30_000 }, // or false (default)
  allowEcho: false, // default
});
// credentials = { payload: string, signature: string } — opaque; pass through unchanged.
```

Unrestricted access requires the explicit named opt-in — never an empty list:

```ts
const broad = signer.sign({
  channels: { kind: "all" },
  permissions: { kind: "all", read: true, write: false },
});
```

Signing is synchronous and deterministic for fixed inputs; a `clock` option exists for tests.

## Credential endpoint (shipped API, framework-neutral pattern)

The application authenticates its own user, derives authorized claims server-side, and signs. Never trust permissions requested by the browser.

```ts
// POST /api/realtime-credentials  — body: { channelReference, reason, replayLookbackMs? }
async function handleCredentialRequest(
  request: AppRequest,
): Promise<AppResponse> {
  const user = await authenticate(request); // your auth
  const { channelReference, replayLookbackMs } = await request.json();

  if (!user.mayAccessChannel(channelReference)) return forbidden();

  const credentials = signer.sign({
    channels: { kind: "restricted", references: [channelReference] },
    permissions: derivePermissionsFor(user, channelReference), // server decides
    reference: user.tokenReference,
    replay:
      typeof replayLookbackMs === "number"
        ? { lookbackMs: replayLookbackMs }
        : false,
  });

  return json(credentials); // { payload, signature }
}
```

Credentials are short-lived: sign fresh per request, never cache or backdate.

## Server-side realtime client

When a trusted server itself consumes realtime, `createCredentialProvider` bridges the signer to the client SDK's `CredentialProvider` — fresh claims and timestamp per connection attempt, cancellation passed through:

```ts
import { createClient } from "@useceleris/client";
import { createSigner, createCredentialProvider } from "@useceleris/server";

const signer = createSigner({
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!,
});

const client = createClient({
  appId: process.env.CELERIS_APP_ID!,
  credentialProvider: createCredentialProvider({
    signer,
    claims: (request) => ({
      // request.reason: "initial" | "reconnect"
      // request.replayLookbackMs flows into replay on reconnect:
      channels: { kind: "restricted", references: [request.channelReference] },
      permissions: { kind: "all", read: true, write: true },
      reference: "service-worker-1",
      replay:
        request.replayLookbackMs !== undefined
          ? { lookbackMs: request.replayLookbackMs }
          : false,
    }),
  }),
});

const channel = client.channel("room-42");
await channel.connect();
```

`claims()` is authoritative: nothing from the untrusted request can widen scope beyond what it returns.

## Publish over HTTP (shipped)

A backend that only sends messages publishes with `httpPublish`, one HTTP request for each message, without a WebSocket. Each call signs its own request, which covers the channel, the segment, the message id, the reference and the SHA-256 of the body. The payload must not be empty:

```ts
import { createPublisher, HttpPublishError } from "@useceleris/server";

const publisher = createPublisher({
  appId: process.env.CELERIS_APP_ID!, // public; the same for all the API keys of the app
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!,
  // baseUrl defaults to https://realtime.useceleris.com; set it only for a
  // local or self-hosted stack, for example "http://localhost:9001".
});

try {
  const { messageId, timestamp } = await publisher.httpPublish({
    channel: "room-42",
    segment: "chat",
    payload: new TextEncoder().encode("build passed"), // or a string, sent as UTF-8
    messageId: "build-1842", // optional; a repeat with this id is not delivered again
    reference: "build-notifier", // optional; subscribers see it as the token reference
  });
  // messageId: the id that subscribers receive; timestamp: RFC 3339, from the server
  console.log(messageId, timestamp);
} catch (error) {
  if (error instanceof HttpPublishError) {
    // error.status, error.serverMessage and, on 429, error.retryAfterSeconds
  }

  throw error;
}
```

A refusal is an `HttpPublishError`; a request that does not complete rejects with the error from `fetch`. The SDK does not retry. The SDK does not follow a redirect: a `3xx` answer is a refusal.

## Verify a webhook (shipped)

`verifyWebhook` checks one delivery: the `Celeris-Signature` header, the raw body and the secret of the endpoint. It returns nothing when the delivery is valid. Give it the body as raw bytes, before any JSON parsing:

```ts
import { verifyWebhook, WebhookVerificationError } from "@useceleris/server";

async function handleCelerisWebhook(request: Request): Promise<Response> {
  // Read the raw bytes. Do not parse the JSON before the verification.
  const body = new Uint8Array(await request.arrayBuffer());

  try {
    verifyWebhook({
      signatureHeader: request.headers.get("Celeris-Signature") ?? "",
      body,
      secret: process.env.CELERIS_WEBHOOK_SECRET!,
    });
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      return new Response(null, { status: 400 });
    }

    throw error;
  }

  const { events } = JSON.parse(new TextDecoder().decode(body)) as {
    events: { id: string; type: string; created_at: number; data: unknown }[];
  };

  for (const event of events) {
    console.log(event.id, event.type);
  }

  return new Response(null, { status: 200 });
}
```

`error.reason` is `"MalformedHeader"`, `"SignatureMismatch"` or `"TimestampOutsideTolerance"`. A delivery can arrive two times, so use the event `id` to find a repeat.

## What never appears here

Signing in a browser, secrets in client code, a second transport or reconnect implementation, credential caching, or any dependency cycle — the dependency direction is server → client only.
