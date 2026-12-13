import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { createPublisher } from "../../src/http-publish";
import { HttpPublishError } from "../../src/http-publish-error";
import {
  publisherOptions,
  sentRequest,
  stubFetch,
} from "../helpers/http-publish";

const message = { channel: "room-42", segment: "chat", payload: "body-text" };

afterEach(() => vi.unstubAllGlobals());

async function refusal(response: Response): Promise<HttpPublishError> {
  stubFetch(() => response);
  const failure: unknown = await createPublisher(publisherOptions)
    .httpPublish(message)
    .then(
      () => undefined,
      (error: unknown) => error,
    );

  expect(failure).toBeInstanceOf(HttpPublishError);

  return failure as HttpPublishError;
} // end function refusal

test.each([
  { status: 400, serverMessage: "Body is required" },
  { status: 403, serverMessage: "Invalid signature" },
  { status: 413, serverMessage: "Message too large" },
  { status: 503, serverMessage: "Rate limiter unavailable" },
])(
  "throws HttpPublishError for a $status answer",
  async ({ status, serverMessage }) => {
    const error = await refusal(
      Response.json({ message: serverMessage }, { status }),
    );

    expect(error).toMatchObject({
      name: "HttpPublishError",
      code: "HttpPublish",
      message: "The server refused the HTTP publish.",
      status,
      serverMessage,
      retryAfterSeconds: undefined,
    });
  },
);

test("reads retryAfterSeconds from the JSON of a 429 answer", async () => {
  const error = await refusal(
    Response.json(
      {
        message: "Account message rate limit exceeded",
        retry_after_seconds: 3,
      },
      { status: 429, headers: { "Retry-After": "3" } },
    ),
  );

  expect(error).toMatchObject({
    status: 429,
    serverMessage: "Account message rate limit exceeded",
    retryAfterSeconds: 3,
  });
});

test("reads retryAfterSeconds from the Retry-After header when the JSON has none", async () => {
  const error = await refusal(
    new Response("Too Many Requests", {
      status: 429,
      headers: { "Retry-After": "7" },
    }),
  );

  expect(error).toMatchObject({
    status: 429,
    serverMessage: undefined,
    retryAfterSeconds: 7,
  });
});

test("ignores a Retry-After header that is not a number of seconds", async () => {
  const error = await refusal(
    Response.json(
      { message: "Rate limit exceeded" },
      {
        status: 429,
        headers: { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" },
      },
    ),
  );

  expect(error.retryAfterSeconds).toBeUndefined();
});

test("leaves serverMessage undefined for an answer without JSON", async () => {
  const error = await refusal(
    new Response("<html>Bad Gateway</html>", { status: 502 }),
  );

  expect(error).toMatchObject({ status: 502, serverMessage: undefined });
});

test("puts no secret, signature, body hash or body in the error", async () => {
  const fetchStub = stubFetch(() =>
    Response.json({ message: "Invalid signature" }, { status: 403 }),
  );
  const failure: unknown = await createPublisher(publisherOptions)
    .httpPublish(message)
    .then(
      () => undefined,
      (error: unknown) => error,
    );

  const request = sentRequest(fetchStub);
  const serialized = JSON.stringify(
    failure,
    Object.getOwnPropertyNames(failure),
  );

  for (const sensitive of [
    publisherOptions.signingSecret,
    request.headers["X-Celeris-Signature"]!,
    request.headers["X-Celeris-Body-Sha256"]!,
    message.payload,
  ]) {
    expect(serialized).not.toContain(sensitive);
  }
});

test("passes a fetch rejection through unchanged", async () => {
  const networkFailure = new TypeError("fetch failed");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(networkFailure)),
  );

  await expect(
    createPublisher(publisherOptions).httpPublish(message),
  ).rejects.toBe(networkFailure);
});

test("does not follow a 307 answer and sends no request to its location", async () => {
  const requestedPaths: string[] = [];
  const server = createServer((request, response) => {
    requestedPaths.push(request.url ?? "");

    if (request.url?.startsWith("/a/")) {
      response.writeHead(307, { Location: "/b/channel" }).end();

      return;
    }

    response.writeHead(202).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const { port } = server.address() as AddressInfo;
    const publisher = createPublisher({
      ...publisherOptions,
      baseUrl: `http://127.0.0.1:${port}/a`,
    });

    const error: unknown = await publisher.httpPublish(message).then(
      () => undefined,
      (failure: unknown) => failure,
    );

    expect(error).toBeInstanceOf(HttpPublishError);
    expect(error).toMatchObject({ status: 307 });
    expect(requestedPaths).toHaveLength(1);
    expect(requestedPaths[0]).toMatch(/^\/a\//);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
