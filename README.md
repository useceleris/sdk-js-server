# @useceleris/server

[![npm](https://img.shields.io/npm/v/@useceleris/server)](https://www.npmjs.com/package/@useceleris/server)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Credential signing for Celeris on your trusted server, HTTP publish for backends that only send, and a bridge to [`@useceleris/client`](https://www.npmjs.com/package/@useceleris/client) for backends that connect themselves. Node.js, Bun and Deno.

## How it fits

Your server authenticates the user, decides what they may access (the claims), and signs those claims with your Celeris signing secret. The browser or app fetches the resulting `{ payload, signature }` from your endpoint and hands it to `@useceleris/client`, which connects with it. The secret never leaves your server.

```text
app ── POST /api/realtime-credentials ──▶ your server: authenticate → authorize → sign
app ◀── { payload, signature } ──────────
app ── @useceleris/client ──────────────▶ Celeris
```

## Install

```sh
npm install @useceleris/server
```

Runs on Node.js 22.15+, Bun 1.3+ and Deno 2.5+, on trusted servers only. Signing needs `TextEncoder` and nothing runtime-specific; `httpPublish` also needs `fetch`. `@useceleris/client` is a peer dependency used for types only: npm installs it, an app using both packages shares one copy, and this package's bundle contains no client code.

## Sign credentials

```ts
import { createSigner } from "@useceleris/server";

const signer = createSigner({
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!,
});

const credentials = signer.sign({
  channels: { kind: "restricted", references: ["room-42"] },
  permissions: {
    kind: "restricted",
    segments: [{ segmentId: "chat", read: true, write: true }],
  },
  reference: "user-8317",
});
// { payload, signature }: opaque strings, passed to the client unchanged
```

`createSigner` validates its options at once; they are `clientId` (no colon, CR or LF), `signingSecret` and an optional `clock` returning Unix milliseconds (default `Date.now`, useful in tests), and any other key is rejected. `sign()` is synchronous, stamps the current time and returns the credentials directly. There is nothing to dispose.

## Claims

| Field         | Values                                                                               | Default                     |
| ------------- | ------------------------------------------------------------------------------------ | --------------------------- |
| `channels`    | `{ kind: "restricted", references: string[] }` or `{ kind: "all" }`                  | Required                    |
| `permissions` | `{ kind: "restricted", segments: SegmentClaim[] }` or `{ kind: "all", read, write }` | Required                    |
| `reference`   | Identity label peers see in message metadata and presence                            | Omitted: the server assigns |
| `replay`      | `false`, `true` or `{ lookbackMs }`                                                  | `false`                     |
| `allowEcho`   | Whether the connection receives its own publishes                                    | `false`                     |

- **Channel references** are 1–128 ASCII letters, digits, `-` or `_`; list at least one and none twice. An empty list is rejected, never read as "all".
- **Segment claims** are `{ segmentId, read, write }` with both flags required; a segment id is non-empty without CR or LF, and none may repeat. An empty restricted list grants nothing. A subscription needs `read` and a publish needs `write`: a write-only token publishes and cannot subscribe, and a read-only token subscribes and cannot publish.
- **The default segment** is joined automatically on connect, but membership grants no access: include `{ segmentId: "default", ... }` to use it.
- **`reference`** is non-empty without a colon, CR or LF.
- **`replay`** applies on every segment join: `true` replays what the server still retains for the segment, `{ lookbackMs }` replays only that window (an integer from 0 to 4,294,967,295), and `false` starts from now.
- Unknown claim keys are stripped. Unrestricted access is always the explicit `kind: "all"`.

```ts
signer.sign({
  channels: { kind: "restricted", references: ["room-42", "room-43"] },
  permissions: {
    kind: "restricted",
    segments: [
      { segmentId: "default", read: true, write: false },
      { segmentId: "chat", read: true, write: true },
    ],
  },
  reference: "user-8317",
  replay: { lookbackMs: 30_000 },
  allowEcho: true,
});

signer.sign({
  channels: { kind: "all" },
  permissions: { kind: "all", read: true, write: false },
});
```

## A credential endpoint

Browsers and mobile apps get credentials from an endpoint like this one. It authenticates the user, authorizes the requested channel, chooses permissions server-side and signs fresh for every request. `authenticate`, `canRead` and `canWrite` stand for your own session and permission checks.

```ts
import { createSigner } from "@useceleris/server";

const MAXIMUM_BODY_BYTES = 1_024;

const signer = createSigner({
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!,
});

// POST /api/realtime-credentials with { channelReference, replayLookbackMs? }
export async function handleCredentialRequest(
  request: Request,
): Promise<Response> {
  const user = await authenticate(request);
  if (!user) return Response.json({ error: "sign in" }, { status: 401 });

  // Bounded body: require a declared length within the limit.
  const declaredBytes = Number(request.headers.get("content-length"));
  if (!(declaredBytes > 0 && declaredBytes <= MAXIMUM_BODY_BYTES))
    return Response.json({ error: "invalid body size" }, { status: 413 });

  let channelReference: unknown;
  let replayLookbackMs: unknown;

  try {
    ({ channelReference, replayLookbackMs } = await request.json());
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }

  if (
    typeof channelReference !== "string" ||
    !(await canRead(user, channelReference))
  )
    return Response.json({ error: "forbidden" }, { status: 403 });

  const credentials = signer.sign({
    channels: { kind: "restricted", references: [channelReference] },
    permissions: {
      kind: "restricted",
      segments: [
        {
          segmentId: "chat",
          read: true,
          write: await canWrite(user, channelReference),
        },
      ],
    },
    reference: user.id,
    // The request only suggests a lookback; your policy caps it.
    replay:
      typeof replayLookbackMs === "number" &&
      Number.isInteger(replayLookbackMs) &&
      replayLookbackMs > 0
        ? { lookbackMs: Math.min(replayLookbackMs, 30_000) }
        : false,
  });

  return Response.json(credentials, {
    headers: { "cache-control": "no-store" },
  });
}
```

The handler takes a standard `Request`, so it mounts as a Next.js route handler (`export const POST = handleCredentialRequest`), a Hono route (`c.req.raw`), or with `Bun.serve` and `Deno.serve`. Where your framework has a body limit (Hono's `bodyLimit`, Express's `express.json({ limit })`), use it instead of the length check. [examples/credential-endpoint.ts](examples/credential-endpoint.ts) is the same pattern on `node:http`.

## Publish over HTTP

A backend that only sends messages does not need a WebSocket. `httpPublish` sends one message to one segment in one HTTP request:

```ts
import { createPublisher } from "@useceleris/server";

const publisher = createPublisher({
  appId: process.env.CELERIS_APP_ID!,
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!,
});

const { messageId, timestamp } = await publisher.httpPublish({
  channel: "room-42",
  segment: "chat",
  payload: JSON.stringify({ text: "build passed" }),
  messageId: "build-1842",
});
```

- **`createPublisher`** takes the signer's options (`clientId`, `signingSecret`, optional `clock`), a required `appId` and an optional `baseUrl`. `appId` is the public id of your app: ASCII letters, digits or underscores. All the API keys of an app have the same app id. The request goes to `<baseUrl>/channel/<appId>.<channel>/segments/<segment>/server-messages`, and the signature does not include the app id. `baseUrl` defaults to `https://realtime.useceleris.com`; set it only for a local or self-hosted stack. It must be an absolute `http:` or `https:` URL without a username, a password, a query string or a fragment.
- **`payload`** is a `Uint8Array` or a string, which is sent as UTF-8. It must not be empty: an empty payload is a `Configuration` error, and no request is sent. The body is sent raw, and subscribers receive exactly these bytes.
- **Each call signs its own request.** The SDK sends `X-Celeris-Client-Id`, `X-Celeris-Timestamp` (epoch milliseconds from `clock`), `X-Celeris-Body-Sha256` (the hex SHA-256 of the body) and `X-Celeris-Signature`: the hex HMAC-SHA256 of the timestamp, the channel, the segment, the message id, the reference and the body hash, joined with line feeds. A signature is good for this one message only. The server refuses a timestamp that is more than 5 seconds in the future or more than 60 seconds old.
- **`reference`** is optional: 1 to 128 visible ASCII characters. Subscribers see it as the sender's token reference. Without it, the server makes one.
- **`messageId`** is optional: 1 to 128 visible ASCII characters. A repeat with the same id gets the same answer and is not delivered again, when the same Celeris node takes both requests within 120 seconds. Without it, the server makes an id.
- **The result** is the server's answer: `messageId`, the id that subscribers receive, and `timestamp`, an RFC 3339 time.
- **A refusal** throws `HttpPublishError` with `status`, the server's text in `serverMessage`, and `retryAfterSeconds` when the server sends a wait time (for example on `429`). A request that does not complete rejects with the error from `fetch`. There are no retries.
- **No redirects.** The SDK does not follow a redirect. A `3xx` answer is a refusal, and the SDK sends no second request.

```ts
import { HttpPublishError } from "@useceleris/server";

try {
  await publisher.httpPublish({
    channel: "room-42",
    segment: "chat",
    payload: "hi",
  });
} catch (error) {
  if (
    error instanceof HttpPublishError &&
    error.retryAfterSeconds !== undefined
  ) {
    // Wait error.retryAfterSeconds, then send again with the same messageId.
  }

  throw error;
}
```

## Verify a webhook

A webhook delivery from Celeris has a `Celeris-Signature` header: `t=<unix seconds>,v1=<hex HMAC-SHA256>`. `verifyWebhook` checks it against the raw body and the `whsec_` secret of the endpoint. The body must be the raw bytes (or the same text), before any JSON parsing. A parsed and serialized body has different bytes, and its signature does not match.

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

- **The steps.** The function checks the options, then the header, then the signature, then the time. It makes no request.
- **`toleranceSeconds`** is optional: a whole number of 0 or more. The default is 300. The function refuses a `t` that is more than this many seconds from the `clock` time (epoch milliseconds, `Date.now` by default).
- **A refusal** throws `WebhookVerificationError` with `reason`: `"MalformedHeader"`, `"SignatureMismatch"` or `"TimestampOutsideTolerance"`. A delivery with a wrong signature is a signature mismatch, also when its `t` is old. Answer a refusal with `400`.
- **Repeats.** A delivery can arrive two times. Use the event `id` to find a repeat.

## A backend that consumes realtime

A trusted server that publishes or subscribes itself connects with `@useceleris/client`. `createCredentialProvider` turns your signer into the client's `credentialProvider`, so it signs locally instead of calling an endpoint:

```ts
import { createClient, textPayload } from "@useceleris/client";
import { createCredentialProvider, createSigner } from "@useceleris/server";

const signer = createSigner({
  clientId: process.env.CELERIS_CLIENT_ID!,
  signingSecret: process.env.CELERIS_SIGNING_SECRET!,
});

const client = createClient({
  appId: process.env.CELERIS_APP_ID!,
  appId: process.env.CELERIS_APP_ID!,
  credentialProvider: createCredentialProvider({
    signer,
    claims: (request) => ({
      channels: { kind: "restricted", references: ["room-42"] },
      permissions: {
        kind: "restricted",
        segments: [{ segmentId: "chat", read: true, write: true }],
      },
      reference: "build-notifier",
      replay:
        request.replayLookbackMs === undefined
          ? false
          : { lookbackMs: Math.min(request.replayLookbackMs, 30_000) },
    }),
  }),
});

const channel = client.channel("room-42");
await channel.connect();
await channel.segment("chat").publish({ payload: textPayload("build passed") });
await channel.close();
```

`claims` runs on every connection attempt, the first and each reconnect, and may be async. It is the only authority over scope: nothing from the request reaches the claims unless your callback puts it there. The provider rejects without signing if the attempt's `request.signal` is aborted before or after `claims` runs. Publishing and recovery then behave exactly as in the client documentation.

## Errors

Failures carry a stable `code`. `HttpPublishError` and `WebhookVerificationError` are exported; the other error classes are not, so match on `code`:

| `code`                | Raised when                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Configuration`       | Invalid options, claims, HTTP publish request or webhook verification, a `clock` that throws or returns a bad time, or a runtime without `fetch` for `httpPublish` |
| `SigningFailed`       | Encoding or HMAC failed while signing                                                                                                                              |
| `HttpPublish`         | The server refused an HTTP publish (`HttpPublishError`: `status`, `serverMessage`, `retryAfterSeconds`)                                                            |
| `WebhookVerification` | A webhook delivery failed verification (`WebhookVerificationError`: `reason`)                                                                                      |

A `Configuration` message names each field that failed and the rule it broke — for example `Invalid claims. channels.references[0]: Must contain only ASCII letters, digits, hyphens (-) or underscores (_).` — and never includes the values, claims or secret.

```ts
try {
  signer.sign({
    channels: { kind: "restricted", references: [] },
    permissions: { kind: "all", read: true, write: false },
  });
} catch (error) {
  if (
    error instanceof Error &&
    "code" in error &&
    error.code === "Configuration"
  )
    console.error(error.message); // "Invalid claims. channels.references: Must list at least one channel reference."
}
```

## Trust boundary and keeping the secret

- The signing secret belongs to a trusted server process only — never a browser, mobile app or public environment variable. This package can be bundled for a browser, and doing so would leak the secret; `@useceleris/client` never depends on it and contains no signing code.
- Use your signing secret, never a client secret. Anyone who holds it can sign credentials for any of your users.
- Authenticate before signing, authorize every requested channel, and choose permissions server-side. Never sign permissions the client asked for, and treat `replayLookbackMs` as a request your policy caps.
- Sign fresh for every request and connection attempt; never cache or backdate. Credentials are opaque access material: pass them through unchanged, return them with `Cache-Control: no-store`, and do not log them. The signer sets no expiry and cannot revoke an open connection; the server applies its own acceptance window.
- Scope each token to the narrowest channels and segments the user needs; `kind: "all"` is an explicit opt-in.

## Further documentation

- Server-side guide: [useceleris.com/docs/sdks/javascript/server](https://useceleris.com/docs/sdks/javascript/server)
- Authentication guide: [useceleris.com/docs/getting-started/authentication](https://useceleris.com/docs/getting-started/authentication)
- API reference: [useceleris.com/docs/api-reference/server](https://useceleris.com/docs/api-reference/server)
- More examples: [EXAMPLES.md](EXAMPLES.md), and runnable programs in [examples/](examples)

## Development

`npm install`, then `npm run check` runs the build, both typechecks, oxlint, Prettier and the local suite. The suite packs this package, installs it into isolated consumers and runs them on Node, Bun and Deno, which must be on `PATH`; [runtime support](docs/runtime-support.md) describes the matrix. `npm run test:celeris` runs the acceptance suites against a real Celeris stack. It reads these variables from a gitignored `.env` or the environment:

- `CELERIS_WS_URL`, `CELERIS_APP_ID`, `CELERIS_CLIENT_ID` and `CELERIS_SIGNING_SECRET`: the stack and an API key of the app.
- `CELERIS_WEBHOOK_SECRET`: the `whsec_` secret of a webhook endpoint of the app. The endpoint has the `message` event and the URL `http://host.docker.internal:{port}/celeris-webhooks`.
- `CELERIS_WEBHOOK_PORT`: the `{port}` of that URL. The webhook test receives the deliveries on this port.

`celeris-sdk-specs/docs/dev-stack.md` shows how to make the endpoint on the local dev stack.

Until the next client release, this package builds and tests against the local client checkout, because the released client has no `appId` option. After `npm install`, run `npm link ../sdk-js-client` and build the client (`npm run build` in `../sdk-js-client`). Run the checks with `CELERIS_CLIENT_SOURCE=../sdk-js-client npm run check`: the isolated consumers then install a tarball of that checkout in place of the registry client. A later `npm install` removes the link.

`@useceleris/client` is a registry dependency. `peerDependencies` takes a caret range from the client version that this package was built against (for example `^1.1.0`), and `devDependencies` pins that version exactly for the tests. Publish the client before a matching version of this package. Add dependencies with `npm install --save-exact` and commit the lockfile.

Read [CONVENTIONS.md](CONVENTIONS.md) and the [code conventions](docs/code-conventions.md) before contributing, and [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## License

[Apache 2.0](LICENSE).
